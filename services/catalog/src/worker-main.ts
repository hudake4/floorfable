// Reads stores in the background, mirrors their pictures and publishes what is complete.
//   worker-main.js                      keep going until stopped
//   worker-main.js --once               read every store once, mirror what is waiting, and stop
//   worker-main.js --once --source x    the same for one store
import { randomUUID } from "node:crypto";
import { hostname } from "node:os";

import { loadSources, loadWorkerConfig } from "./config.ts";
import { assertMigrated, openPool } from "./database.ts";
import { createFetcher } from "./http.ts";
import { mirrorPending } from "./images.ts";
import { IngestStore } from "./ingest-store.ts";
import { consoleLogger as log } from "./log.ts";
import { stopSignal } from "./shutdown.ts";
import { S3Storage } from "./storage.ts";
import { Worker } from "./worker.ts";

const args = process.argv.slice(2);
const only = args.includes("--source") ? args[args.indexOf("--source") + 1] : undefined;
const config = loadWorkerConfig();
const sources = loadSources(config.sourcesPath);
if (args.includes("--source") && !sources.some((s) => s.id === only && s.enabled)) {
  console.error(`No source called "${only}" is switched on. The list has: ${sources.map((s) => s.id).join(", ")}.`);
  process.exit(2);
}

const signal = stopSignal(log);
const pool = openPool(config.databaseUrl);
await assertMigrated(pool);
const store = new IngestStore(pool);
await store.syncSources(sources, config.mirrorUnconfirmed);
const storage = new S3Storage(config.storage);
if (config.storage.manageBucket) {
  await storage.prepareBucket();
}

const { userAgent, concurrency, leaseMs, refreshMs, retryMs, rugHeightCm } = config;
const imageHttp = createFetcher({ userAgent, delayMs: config.imageDelayMs, signal });
const mirrorImages = async () => mirrorPending({ pool, http: imageHttp, storage, log, signal });
const worker = new Worker({
  store,
  sources,
  owner: `${hostname()}-${randomUUID()}`,
  concurrency,
  leaseMs,
  timing: { refreshMs, retryMs },
  rugHeightCm,
  createHttp: (stop) => createFetcher({ userAgent, delayMs: config.requestDelayMs, signal: stop }),
  log,
  signal,
  mirrorImages,
});

const unconfirmed = sources.filter((s) => s.enabled && !s.imageRightsConfirmed).map((s) => s.id);
if (unconfirmed.length > 0) {
  log.warn(
    config.mirrorUnconfirmed
      ? `Mirroring pictures from ${unconfirmed.join(", ")} without confirmed rights, because CATALOG_MIRROR_UNCONFIRMED is on. Don't do this in production.`
      : `Not mirroring pictures from ${unconfirmed.join(", ")}: imageRightsConfirmed isn't set for them, so their products stay unpublished.`,
  );
}

if (args.includes("--once")) {
  let failed = false;
  for (const source of sources.filter((s) => s.enabled && (!only || s.id === only))) {
    if (signal.aborted) {
      break;
    }
    const run = await worker.runNext({ sourceId: source.id, evenIfNotDue: true });
    if (!run) {
      log.warn(`${source.id}: another worker is reading it, so it was left alone.`);
    }
    if (run?.status !== "success") {
      failed = true;
    }
  }
  while (!signal.aborted && (await mirrorImages()).claimed > 0) {}
  process.exitCode = failed ? 1 : 0;
} else {
  log.info(`Reading ${sources.filter((s) => s.enabled).length} stores, ${concurrency} at a time.`);
  await worker.run();
}

await imageHttp.close();
storage.close();
await pool.end();
