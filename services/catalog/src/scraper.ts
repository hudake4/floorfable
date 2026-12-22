import { readProductPage } from "./adapters/page.ts";
import { shopify } from "./adapters/shopify.ts";
import { sitemap } from "./adapters/sitemap.ts";
import { isBlocked, MAX_BLOCKED_IN_A_ROW } from "./adapters/types.ts";
import type { Adapter, ScanReport } from "./adapters/types.ts";
import type { Source } from "./config.ts";
import { HttpError, RobotsError } from "./http.ts";
import type { HttpClient } from "./http.ts";
import { LeaseLostError } from "./ingest-store.ts";
import type { IngestStore, Lease, ProductForSizing, RunCounts, RunStatus } from "./ingest-store.ts";
import type { Logger } from "./log.ts";
import { normalizeProduct, toDescription, toPlainText, withNominalHeight } from "./normalize.ts";
import { shapeOf } from "./taxonomy.ts";
import { message } from "./types.ts";
import type { ProductRecord } from "./types.ts";
import { sizeOptions } from "./variant-size.ts";

export const ADAPTERS: Record<Source["type"], Adapter> = { shopify, sitemap };

/** Products are saved in groups of this many, so the catalog fills up while a long read is still going. */
const BATCH = 100;
/** If more than this share of what we had goes missing at once, assume the read went wrong rather than the stock. */
const SUSPICIOUS = { share: 0.5, minimum: 20 };
const PAGE_RETRY_DAYS = 14;
const MAX_PAGE_FAILURES_IN_A_ROW = 10;

export type ScrapeDeps = {
  store: IngestStore;
  http: HttpClient;
  log: Logger;
  signal?: AbortSignal;
  timing: { refreshMs: number; retryMs: number };
  /** The height to give rugs that don't state one, or null to leave them unpublished. */
  rugHeightCm: number | null;
  adapters?: Partial<typeof ADAPTERS>;
};

export type RunResult = {
  status: Exclude<RunStatus, "running">;
  error: string | null;
} & RunCounts;

/**
 * Reads one store and brings the catalog up to date with it. A store's own failures are written to the run's record,
 * and what was saved before the failure is kept. It throws only if the database fails or the lease is lost, and then
 * the lease runs out by itself and another worker picks the store up.
 */
export async function scrapeSource(source: Source, lease: Lease, deps: ScrapeDeps): Promise<RunResult> {
  const { store, http, log, signal, rugHeightCm, timing } = deps;
  const adapter = deps.adapters?.[source.type] ?? ADAPTERS[source.type];
  const counts: RunCounts = { seen: 0, saved: 0, skipped: 0, archived: 0, sized: 0 };
  const batch: ProductRecord[] = [];
  const stillListed: string[] = [];
  let report: ScanReport | null = null;
  let error: string | null = null;

  const flush = async () => {
    const products = batch.splice(0);
    await store.saveProducts(lease, products);
    counts.saved += products.length;
  };

  log.info(`${source.id}: reading ${source.name}`);
  const products = adapter({ source, http, log });
  try {
    for (;;) {
      let next;
      try {
        next = await products.next();
      } catch (error_) {
        error = signal?.aborted ? "Stopped because the service is shutting down." : message(error_);
        log.error(`${source.id}: stopped early: ${error}`);
        break;
      }
      if (next.done) {
        report = next.value;
        break;
      }
      counts.seen++;
      try {
        const result = normalizeProduct(next.value, source, rugHeightCm);
        if ("skipped" in result) {
          counts.skipped++;
        } else {
          batch.push(result.product);
        }
      } catch (error_) {
        // One odd product shouldn't cost us the other thousand, and it is still on sale.
        counts.skipped++;
        stillListed.push(next.value.externalId);
        log.warn(`${source.id}: couldn't make sense of ${next.value.url}: ${message(error_)}`);
      }
      if (batch.length >= BATCH) {
        await flush();
      }
    }
    await flush();
  } finally {
    await products.return({ complete: false, stillListed: [] });
  }

  let status: RunResult["status"] = report?.complete ? "success" : counts.saved > 0 ? "partial" : "failed";
  if (report) {
    if (report.complete) {
      await store.markListed(lease, [...stillListed, ...report.stillListed]);
      const outcome = await store.archiveUnseen(lease, SUSPICIOUS);
      if ("archived" in outcome) {
        counts.archived = outcome.archived;
      } else {
        status = "partial";
        error = `${outcome.held} of ${outcome.of} products went missing at once, so nothing was removed yet.`;
        log.warn(`${source.id}: ${error}`);
      }
    } else {
      error = `Not everything was read, so nothing was removed: ${report.reason ?? "no reason given"}`;
    }
    if (source.detailPages && source.maxDetailPages > 0) {
      counts.sized = await readDetailPages(source, lease, deps);
    }
  }

  await store.finish(lease, status, error, counts, timing);
  log.info(
    `${source.id}: ${status}. ${counts.seen} listed, ${counts.saved} saved, ${counts.skipped} left out, ${counts.archived} no longer listed, ${counts.sized} sized from their pages`,
  );
  return { status, error, ...counts };
}

/** What a product's page says about the size of each option we know it has. */
export function sizesFromPage(
  product: ProductForSizing,
  html: string,
  source: Pick<Source, "defaultUnit">,
  rugHeightCm: number | null,
) {
  const shape = shapeOf(product.category);
  const page = readProductPage(html, source.defaultUnit, shape);
  const byKey = new Map(
    page.variants.flatMap((v) => [v.externalId, v.sku].filter((key) => key != null).map((key) => [key, v] as const)),
  );
  const sized = sizeOptions(
    product.variants.map((v) => ({
      title: v.title,
      stated: (byKey.get(v.externalId) ?? (v.sku ? byKey.get(v.sku) : undefined))?.dimensions,
    })),
    {
      text: [product.title, product.description ?? "", page.sizeText].join("\n"),
      textSource: "page",
      productSize: page.dimensions,
      unit: source.defaultUnit,
      shape,
    },
  );
  return {
    sizes: product.variants.map((v, i) => {
      const { dimensions, dimensionsSource, heightNominal } = withNominalHeight(
        sized[i]!,
        product.category,
        rugHeightCm,
      );
      return { id: v.id, dimensions, source: dimensionsSource, heightNominal };
    }),
    description: page.description ? toDescription(toPlainText(page.description)) : null,
    images: page.images.filter((url) => /^https?:\/\//.test(url)),
  };
}

/** Opens product pages for products without a full size, a few per run, and keeps whatever sizes they give. */
async function readDetailPages(
  source: Source,
  lease: Lease,
  { store, http, log, signal, rugHeightCm }: ScrapeDeps,
): Promise<number> {
  const wanted = await store.productsNeedingDetail(source.id, PAGE_RETRY_DAYS, source.maxDetailPages);
  let found = 0;
  let failures = 0;
  let blocked = 0;

  for (const product of wanted) {
    if (signal?.aborted) {
      break;
    }
    let response;
    try {
      response = await http.get(product.url, { accept: "text/html" });
    } catch (error) {
      if (error instanceof LeaseLostError || signal?.aborted) {
        throw error;
      }
      if (error instanceof RobotsError && error.forbidden) {
        // A robots.txt that says no won't change soon: don't ask again for a while.
        await store.saveDetail(lease, product.id, null);
        continue;
      }
      log.warn(`${source.id}: couldn't read ${product.url}: ${message(error)}`);
      if (error instanceof HttpError && error.status !== undefined && isBlocked(error.status)) {
        blocked++;
      }
      if (++failures >= MAX_PAGE_FAILURES_IN_A_ROW || blocked >= MAX_BLOCKED_IN_A_ROW) {
        break;
      }
      continue;
    }
    if (isBlocked(response.status)) {
      // Being refused says nothing about the product, so it isn't marked as looked at.
      if (++blocked >= MAX_BLOCKED_IN_A_ROW) {
        log.warn(
          `${source.id}: ${source.name} is refusing its product pages (${response.status}). Leaving them for the next run.`,
        );
        break;
      }
      continue;
    }
    failures = 0;
    blocked = 0;
    const detail = response.ok ? sizesFromPage(product, response.text, source, rugHeightCm) : null;
    await store.saveDetail(lease, product.id, detail);
    if (detail?.sizes.some(({ dimensions: d }) => d.widthCm !== null && d.depthCm !== null && d.heightCm !== null)) {
      found++;
    }
  }
  return found;
}
