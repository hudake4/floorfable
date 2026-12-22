import type { HttpClient } from "../http-types.ts";
import type { IngestStore } from "../ingest/ingest-store.ts";
import type { ClaimFilter, Lease, Timing } from "../ingest/types.ts";
import type { Logger } from "../log.ts";
import { message } from "../message.ts";
import { pause } from "../pause.ts";
import { scrapeSource } from "../scrape/scrape-source.ts";
import type { RunResult, ScrapeDeps } from "../scrape/types.ts";
import type { Source } from "../sources.ts";

export type WorkerOptions = {
  store: IngestStore;
  sources: readonly Source[];
  owner: string;
  concurrency: number;
  leaseMs: number;
  timing: Timing;
  rugHeightCm: number | null;
  createHttp: (signal: AbortSignal) => HttpClient;
  log: Logger;
  signal: AbortSignal;
  idleMs?: number;
  mirrorImages?: () => Promise<{ claimed: number }>;
  adapters?: ScrapeDeps["adapters"];
};

type Work = () => Promise<boolean>;

const RENEWALS_PER_LEASE = 3;

export class Worker {
  private readonly options: WorkerOptions;
  private readonly byId: ReadonlyMap<string, Source>;

  constructor(options: WorkerOptions) {
    this.options = options;
    this.byId = new Map(options.sources.map((source) => [source.id, source]));
  }

  async run(): Promise<void> {
    const { concurrency, mirrorImages } = this.options;
    const readStore: Work = async () => (await this.runNext()) !== null;
    const loops = Array.from({ length: concurrency }, async () => this.repeat(readStore));
    if (mirrorImages) {
      loops.push(this.repeat(async () => hasClaimed(await mirrorImages())));
    }
    await Promise.all(loops);
  }

  async runNext(only?: ClaimFilter): Promise<RunResult | null> {
    const lease = await this.options.store.claim(this.options.owner, this.options.leaseMs, only);
    if (!lease) {
      return null;
    }
    const source = this.byId.get(lease.sourceId);
    return source ? this.read(source, lease) : this.refuseUnknown(lease);
  }

  private async repeat(work: Work): Promise<void> {
    const { signal, idleMs = 15_000 } = this.options;
    for await (const isBusy of this.rounds(work)) {
      if (!isBusy) {
        await pause(idleMs, signal);
      }
    }
  }

  private async *rounds(work: Work): AsyncGenerator<boolean> {
    while (!this.options.signal.aborted) {
      yield this.attempt(work);
    }
  }

  private async attempt(work: Work): Promise<boolean> {
    try {
      return await work();
    } catch (error) {
      if (!this.options.signal.aborted) {
        this.options.log.error(message(error));
      }
      return false;
    }
  }

  private async refuseUnknown(lease: Lease): Promise<RunResult> {
    const { store, timing } = this.options;
    const status = "failed";
    const counts = { seen: 0, saved: 0, skipped: 0, archived: 0, sized: 0 };
    const error = "This worker doesn't know the store. Is its sources.json out of date?";
    await store.finish(lease, { status, error, counts }, timing);
    return { status, error, ...counts };
  }

  private async read(source: Source, lease: Lease): Promise<RunResult> {
    const { store, leaseMs, log, timing, rugHeightCm, adapters, createHttp } = this.options;
    const lost = new AbortController();
    const signal = AbortSignal.any([this.options.signal, lost.signal]);
    const heartbeat = setInterval(() => {
      void this.renew(lease, lost);
    }, leaseMs / RENEWALS_PER_LEASE);
    const http = createHttp(signal);
    try {
      return await scrapeSource(source, lease, { store, http, log, signal, timing, rugHeightCm, adapters });
    } finally {
      clearInterval(heartbeat);
      await http.close();
    }
  }

  private async renew(lease: Lease, lost: AbortController): Promise<void> {
    const { store, leaseMs, log } = this.options;
    try {
      if (!(await store.renew(lease, leaseMs))) {
        lost.abort(new Error(`Lost the lease on ${lease.sourceId}`));
      }
    } catch (error) {
      log.warn(`${lease.sourceId}: couldn't renew the lease: ${message(error)}`);
    }
  }
}

function hasClaimed({ claimed }: { claimed: number }): boolean {
  return claimed > 0;
}
