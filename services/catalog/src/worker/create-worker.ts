import { randomUUID } from "node:crypto";
import { hostname } from "node:os";

import type { WorkerConfig } from "../config.ts";
import { createFetcher } from "../http.ts";
import type { IngestStore } from "../ingest/ingest-store.ts";
import { consoleLogger as log } from "../log.ts";
import type { Source } from "../sources.ts";
import { Worker } from "./worker.ts";

export type WorkerSetup = {
  config: WorkerConfig;
  sources: readonly Source[];
  store: IngestStore;
  signal: AbortSignal;
  mirrorImages: () => Promise<{ claimed: number }>;
};

export function createWorker({ config, sources, store, signal, mirrorImages }: WorkerSetup): Worker {
  const { userAgent, requestDelayMs, concurrency, leaseMs, refreshMs, retryMs, rugHeightCm } = config;
  return new Worker({
    store,
    sources,
    owner: `${hostname()}-${randomUUID()}`,
    concurrency,
    leaseMs,
    timing: { refreshMs, retryMs },
    rugHeightCm,
    createHttp: (stop) => createFetcher({ userAgent, delayMs: requestDelayMs, signal: stop }),
    log,
    signal,
    mirrorImages,
  });
}
