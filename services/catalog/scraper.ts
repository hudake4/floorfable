import { shopify } from "./adapters/shopify.ts";
import { sitemap } from "./adapters/sitemap.ts";
import { readPageSize } from "./adapters/page.ts";
import type { Adapter } from "./adapters/types.ts";
import type { Source } from "./config.ts";
import { CatalogDb, type RunRecord, type RunStatus } from "./db.ts";
import { HttpError, RobotsError, type HttpClient } from "./http.ts";
import type { Logger } from "./log.ts";
import { normalizeProduct } from "./normalize.ts";
import type { ProductRecord } from "./types.ts";

export const ADAPTERS: Record<Source["type"], Adapter> = { shopify, sitemap };

/** Products are saved in groups of this many, so the catalog fills up while a long read is still going. */
const BATCH = 100;
/** If a store suddenly lists fewer than this share of what we had, assume the read went wrong rather than the stock. */
const SUSPICIOUS_SHARE = 0.5;
/** Too few products for a drop to mean anything. */
const SUSPICIOUS_MIN = 20;
const PAGE_RETRY_DAYS = 14;
const GONE_FOR_DAYS = 90;
const DAY_MS = 86_400_000;
const MAX_PAGE_FAILURES_IN_A_ROW = 10;

export interface ScrapeDeps {
  db: CatalogDb;
  http: HttpClient;
  log: Logger;
  now?: () => Date;
  adapters?: Partial<typeof ADAPTERS>;
  signal?: AbortSignal;
}

const message = (error: unknown) => (error instanceof Error ? error.message : String(error));

/**
 * Reads one store and brings the catalog up to date with it. Never throws for a store's own failures:
 * what happened is written to the run's record, and what was saved before the failure is kept.
 */
export async function scrapeSource(source: Source, deps: ScrapeDeps): Promise<RunRecord> {
  const { db, http, log, signal } = deps;
  const now = deps.now ?? (() => new Date());
  const adapter = (deps.adapters ?? ADAPTERS)[source.type] ?? ADAPTERS[source.type];

  const startedAt = now().toISOString();
  const runId = db.startRun(source.id, startedAt);
  const wasListed = db.activeCount(source.id);
  const counts = { seen: 0, saved: 0, skipped: 0, deactivated: 0, sized: 0 };
  let status: RunStatus = "success";
  let error: string | null = null;
  const batch: ProductRecord[] = [];

  const flush = () => {
    if (batch.length === 0) return;
    db.upsertProducts(batch, now().toISOString());
    counts.saved += batch.length;
    batch.length = 0;
  };

  log.info(`${source.id}: reading ${source.name}`);
  let finishedReading = false;
  try {
    for await (const raw of adapter({ source, http, log })) {
      counts.seen++;
      try {
        const result = normalizeProduct(raw, source);
        if ("skipped" in result) counts.skipped++;
        else batch.push(result.product);
      } catch (problem) {
        // One odd product shouldn't cost us the other thousand.
        counts.skipped++;
        log.warn(`${source.id}: couldn't make sense of ${raw.url}: ${message(problem)}`);
      }
      if (batch.length >= BATCH) flush();
    }
    finishedReading = true;
  } catch (problem) {
    error = message(problem);
    if (signal?.aborted) error = "Stopped because the service is shutting down.";
    status = "failed";
    log.error(`${source.id}: stopped early: ${error}`);
  }
  flush();

  if (finishedReading) {
    if (wasListed >= SUSPICIOUS_MIN && counts.saved < wasListed * SUSPICIOUS_SHARE) {
      // Keep what we had. A store that really dropped most of its range will show it on the next run too.
      status = "partial";
      error = `The store listed only ${counts.saved} furniture products where ${wasListed} were listed before, so nothing was removed.`;
      log.warn(`${source.id}: ${error}`);
    } else {
      counts.deactivated = db.deactivateUnseen(source.id, startedAt);
      db.pruneInactive(new Date(now().getTime() - GONE_FOR_DAYS * DAY_MS).toISOString());
    }
    if (source.detailPages && source.maxDetailPages > 0) counts.sized = await findSizesOnPages(source, deps, now);
  } else if (counts.saved > 0) {
    status = "partial";
  }

  db.finishRun(runId, { status, error, ...counts }, now().toISOString());
  const run = db.lastRun(source.id)!;
  log.info(
    `${source.id}: ${run.status}. ${counts.seen} listed, ${counts.saved} saved, ${counts.skipped} left out, ${counts.deactivated} no longer listed, ${counts.sized} sizes found on pages`,
  );
  return run;
}

/** Opens product pages for products with no size, a few per run, and keeps whatever sizes they give. */
async function findSizesOnPages(source: Source, { db, http, log, signal }: ScrapeDeps, now: () => Date): Promise<number> {
  const checkedBefore = new Date(now().getTime() - PAGE_RETRY_DAYS * DAY_MS).toISOString();
  const wanted = db.productsNeedingSize(source.id, checkedBefore, source.maxDetailPages);
  let found = 0;
  let failures = 0;

  for (const { id, url } of wanted) {
    if (signal?.aborted) break;
    try {
      const response = await http.get(url, { accept: "text/html" });
      // A page that's gone or a robots.txt that says no won't change soon: don't ask again for a while.
      const size = response.ok ? readPageSize(response.text, source.defaultUnit) : null;
      db.saveSize(id, size, now().toISOString());
      if (size) found++;
      failures = 0;
    } catch (error) {
      if (error instanceof RobotsError && /asks bots not to fetch/.test(error.message)) {
        db.saveSize(id, null, now().toISOString());
        continue;
      }
      log.warn(`${source.id}: couldn't read ${url}: ${message(error)}`);
      if (++failures >= MAX_PAGE_FAILURES_IN_A_ROW || !(error instanceof HttpError || error instanceof RobotsError)) break;
    }
  }
  return found;
}
