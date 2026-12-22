import { ADAPTERS } from "../adapters/index.ts";
import type { ScanReport } from "../adapters/types.ts";
import type { FinishedStatus, Lease, RunCounts } from "../ingest/types.ts";
import { message } from "../message.ts";
import type { Source } from "../sources.ts";
import { readDetailPages } from "./detail-pages.ts";
import { Intake } from "./intake.ts";
import { Scan } from "./scan.ts";
import type { RunResult, ScrapeDeps } from "./types.ts";

type Conclusion = { status: FinishedStatus; error: string | null; archived: number };

const SUSPICIOUS = { share: 0.5, minimum: 20 };

export async function scrapeSource(source: Source, lease: Lease, deps: ScrapeDeps): Promise<RunResult> {
  const { store, log, timing, rugHeightCm } = deps;
  log.info(`${source.id}: reading ${source.name}`);
  const intake = new Intake({ store, lease, source, rugHeightCm, log });
  const scan = await readListing(source, intake, deps);
  const { report } = scan;
  const { status, error, archived } = report
    ? await compareWithStore(report, { source, lease, intake, deps })
    : stoppedEarly(scan.problem, { source, intake, deps });
  const readsDetails = report !== null && source.detailPages && source.maxDetailPages > 0;
  const sized = readsDetails ? await readDetailPages(source, lease, deps) : 0;
  const counts: RunCounts = { ...intake.counts, archived, sized };
  await store.finish(lease, { status, error, counts }, timing);
  log.info(`${source.id}: ${status}. ${describe(counts)}`);
  return { status, error, ...counts };
}

async function readListing(source: Source, intake: Intake, { adapters, http, log }: ScrapeDeps): Promise<Scan> {
  const adapter = adapters?.[source.type] ?? ADAPTERS[source.type];
  const scan = new Scan();
  for await (const raw of scan.follow(adapter({ source, http, log }))) {
    await intake.take(raw);
  }
  await intake.flush();
  return scan;
}

type Run = { source: Source; intake: Intake; deps: ScrapeDeps };

function stoppedEarly(problem: unknown, { source, intake, deps }: Run): Conclusion {
  const error = deps.signal?.aborted === true ? "Stopped because the service is shutting down." : message(problem);
  deps.log.error(`${source.id}: stopped early: ${error}`);
  return { status: statusOfPartRead(intake), error, archived: 0 };
}

async function compareWithStore(
  report: ScanReport,
  { source, lease, intake, deps }: Run & { lease: Lease },
): Promise<Conclusion> {
  const { store, log } = deps;
  if (!report.complete) {
    const error = `Not everything was read, so nothing was removed: ${report.reason ?? "no reason given"}`;
    return { status: statusOfPartRead(intake), error, archived: 0 };
  }
  await store.markListed(lease, [...intake.unclear, ...report.stillListed]);
  const outcome = await store.archiveUnseen(lease, SUSPICIOUS);
  if ("archived" in outcome) {
    return { status: "success", error: null, archived: outcome.archived };
  }
  const error = `${outcome.held} of ${outcome.of} products went missing at once, so nothing was removed yet.`;
  log.warn(`${source.id}: ${error}`);
  return { status: "partial", error, archived: 0 };
}

function statusOfPartRead({ counts }: Intake): FinishedStatus {
  return counts.saved > 0 ? "partial" : "failed";
}

function describe({ seen, saved, skipped, archived, sized }: RunCounts): string {
  return `${seen} listed, ${saved} saved, ${skipped} left out, ${archived} no longer listed, ${sized} sized from their pages`;
}
