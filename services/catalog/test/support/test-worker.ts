import { randomUUID } from "node:crypto";

import type { Timing } from "../../src/ingest/types.ts";
import { Worker } from "../../src/worker/worker.ts";
import type { WorkerOptions } from "../../src/worker/worker.ts";
import { fakeHttp } from "./fake-http.ts";
import { recordingLog } from "./logs.ts";

export type WorkerNeeds = Pick<WorkerOptions, "store" | "sources"> & Partial<WorkerOptions>;

const TIMING: Timing = { refreshMs: 6 * 3_600_000, retryMs: 30 * 60_000 };

export function createTestWorker(options: WorkerNeeds): Worker {
  return new Worker({
    owner: randomUUID(),
    concurrency: 1,
    leaseMs: 60_000,
    timing: TIMING,
    rugHeightCm: null,
    createHttp: () => fakeHttp({}),
    log: recordingLog(),
    signal: new AbortController().signal,
    idleMs: 20,
    ...options,
  });
}
