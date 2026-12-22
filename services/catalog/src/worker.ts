import { setTimeout as delay } from "node:timers/promises";

import type { Source } from "./config.ts";
import type { HttpClient } from "./http.ts";
import type { IngestStore, Lease } from "./ingest-store.ts";
import type { Logger } from "./log.ts";
import { scrapeSource } from "./scraper.ts";
import type { RunResult, ScrapeDeps } from "./scraper.ts";
import { message } from "./types.ts";

/**
 * Keeps the catalog fresh. Several stores are read side by side so a slow one doesn't hold up the rest, but a lease
 * in the database makes sure each store is only ever read by one worker, wherever that worker runs.
 */

export type WorkerOptions = {
  store: IngestStore;
  sources: Source[];
  owner: string;
  concurrency: number;
  leaseMs: number;
  timing: ScrapeDeps["timing"];
  rugHeightCm: number | null;
  /** A fresh client for each run, so that a store's changes to robots.txt are noticed. */
  createHttp: (signal: AbortSignal) => HttpClient;
  log: Logger;
  signal: AbortSignal;
  /** How long to wait when nothing is due. */
  idleMs?: number;
  /** Mirrors a batch of pictures and says how many it took on. */
  mirrorImages?: () => Promise<{ claimed: number }>;
  adapters?: ScrapeDeps["adapters"];
};

export class Worker {
  private readonly options: WorkerOptions;
  private readonly byId: Map<string, Source>;

  constructor(options: WorkerOptions) {
    this.options = options;
    this.byId = new Map(options.sources.map((s) => [s.id, s]));
  }

  /** Works until told to stop, then finishes what it is in the middle of. */
  async run() {
    const { concurrency, mirrorImages } = this.options;
    const loops = Array.from({ length: concurrency }, async () =>
      this.loop(async () => (await this.runNext()) !== null),
    );
    if (mirrorImages) {
      loops.push(this.loop(async () => (await mirrorImages()).claimed > 0));
    }
    await Promise.all(loops);
  }

  /** Repeats some work for as long as there is any, and checks back now and then when there isn't. */
  private async loop(work: () => Promise<boolean>) {
    const { signal, log, idleMs = 15_000 } = this.options;
    while (!signal.aborted) {
      let busy = false;
      try {
        busy = await work();
      } catch (error) {
        if (!signal.aborted) {
          log.error(message(error));
        }
      }
      if (!busy) {
        await delay(idleMs, undefined, { signal }).catch(() => {});
      }
    }
  }

  /** Reads the next store that is due, if any. */
  async runNext(only?: Parameters<IngestStore["claim"]>[2]): Promise<RunResult | null> {
    const lease = await this.options.store.claim(this.options.owner, this.options.leaseMs, only);
    return lease ? this.runLeased(lease) : null;
  }

  private async runLeased(lease: Lease): Promise<RunResult> {
    const { store, leaseMs, log, signal, timing, rugHeightCm, adapters, createHttp } = this.options;
    const source = this.byId.get(lease.sourceId);
    if (!source) {
      // An older worker with a shorter list can meet a store it has never heard of.
      const none = { seen: 0, saved: 0, skipped: 0, archived: 0, sized: 0 };
      const error = "This worker doesn't know the store. Is its sources.json out of date?";
      await store.finish(lease, "failed", error, none, timing);
      return { status: "failed", error, ...none };
    }

    const lost = new AbortController();
    const stop = AbortSignal.any([signal, lost.signal]);
    const heartbeat = setInterval(() => {
      store.renew(lease, leaseMs).then(
        (ours) => !ours && lost.abort(new Error(`Lost the lease on ${lease.sourceId}`)),
        // The database may be back before the lease runs out. If not, the next write is refused.
        (error) => log.warn(`${lease.sourceId}: couldn't renew the lease: ${message(error)}`),
      );
    }, leaseMs / 3);
    const http = createHttp(stop);
    try {
      return await scrapeSource(source, lease, { store, http, log, signal: stop, timing, rugHeightCm, adapters });
    } finally {
      clearInterval(heartbeat);
      await http.close();
    }
  }
}
