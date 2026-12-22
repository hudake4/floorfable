import type { Logger } from "../log.ts";
import type { RunResult } from "../scrape/types.ts";
import type { Source } from "../sources.ts";
import type { Worker } from "./worker.ts";

export type Once = {
  worker: Worker;
  sources: readonly Source[];
  mirrorImages: () => Promise<{ claimed: number }>;
  log: Logger;
  signal: AbortSignal;
};

type Reading = { source: Source; run: RunResult | null };

export async function runOnce({ worker, sources, mirrorImages, log, signal }: Once): Promise<boolean> {
  let allWell = true;
  for await (const { source, run } of readEach(worker, sources, signal)) {
    if (!run) {
      log.warn(`${source.id}: another worker is reading it, so it was left alone.`);
    }
    allWell &&= run?.status === "success";
  }
  for await (const { claimed } of batches(mirrorImages, signal)) {
    if (claimed === 0) {
      break;
    }
  }
  return allWell;
}

async function* readEach(worker: Worker, sources: readonly Source[], signal: AbortSignal): AsyncGenerator<Reading> {
  for (const source of sources) {
    if (signal.aborted) {
      return;
    }
    yield readOne(worker, source);
  }
}

async function readOne(worker: Worker, source: Source): Promise<Reading> {
  return { source, run: await worker.runNext({ sourceId: source.id, evenIfNotDue: true }) };
}

async function* batches(mirrorImages: Once["mirrorImages"], signal: AbortSignal): AsyncGenerator<{ claimed: number }> {
  while (!signal.aborted) {
    yield mirrorImages();
  }
}
