import process from "node:process";
import { parseArgs } from "node:util";

import { loadWorkerConfig } from "../config.ts";
import type { WorkerConfig } from "../config.ts";
import { createFetcher } from "../http.ts";
import { mirrorPending } from "../images/mirror.ts";
import type { Mirrored } from "../images/mirror.ts";
import { consoleLogger as log } from "../log.ts";
import { stopSignal } from "../shutdown.ts";
import { loadSources } from "../sources.ts";
import type { Source } from "../sources.ts";
import { createWorker } from "./create-worker.ts";
import { openServices } from "./open-services.ts";
import type { Services } from "./open-services.ts";
import { runOnce } from "./run-once.ts";

type Job = {
  config: WorkerConfig;
  sources: readonly Source[];
  chosen: readonly Source[];
  isOnce: boolean;
  services: Services;
  signal: AbortSignal;
};

const UNKNOWN_SOURCE_EXIT_CODE = 2;

export async function runWorker(): Promise<void> {
  const { once: isOnce = false, source: only } = parseArgs({
    options: { once: { type: "boolean" }, source: { type: "string" } },
  }).values;
  const config = loadWorkerConfig();
  const sources = await loadSources(config.sourcesPath);
  const chosen = sources.filter(({ enabled, id }) => enabled && (only ?? id) === id);
  if (only !== undefined && chosen.length === 0) {
    const known = sources.map(({ id }) => id).join(", ");
    log.error(`No source called "${only}" is switched on. The list has: ${known}.`);
    process.exitCode = UNKNOWN_SOURCE_EXIT_CODE;
    return;
  }
  const signal = stopSignal(log);
  const services = await openServices(config, sources);
  await work({ config, sources, chosen, isOnce, services, signal });
  services.storage.close();
  await services.pool.end();
}

async function work({ config, sources, chosen, isOnce, services, signal }: Job): Promise<void> {
  const http = createFetcher({ userAgent: config.userAgent, delayMs: config.imageDelayMs, signal });
  const mirrorImages = async (): Promise<Mirrored> => mirrorPending({ ...services, http, log, signal });
  const worker = createWorker({ config, sources, store: services.store, signal, mirrorImages });
  noteUnconfirmed(sources, config);
  if (isOnce) {
    const allWell = await runOnce({ worker, sources: chosen, mirrorImages, log, signal });
    process.exitCode = allWell ? 0 : 1;
  } else {
    const enabled = sources.filter((source) => source.enabled);
    log.info(`Reading ${enabled.length} stores, ${config.concurrency} at a time.`);
    await worker.run();
  }
  await http.close();
}

function noteUnconfirmed(sources: readonly Source[], { mirrorUnconfirmed }: WorkerConfig): void {
  const unconfirmed = sources.filter(({ enabled, imageRightsConfirmed }) => enabled && !imageRightsConfirmed);
  if (unconfirmed.length > 0) {
    const names = unconfirmed.map(({ id }) => id).join(", ");
    log.warn(
      mirrorUnconfirmed
        ? `Mirroring pictures from ${names} without confirmed rights, because CATALOG_MIRROR_UNCONFIRMED is on. Don't do this in production.`
        : `Not mirroring pictures from ${names}: imageRightsConfirmed isn't set for them, so their products stay unpublished.`,
    );
  }
}
