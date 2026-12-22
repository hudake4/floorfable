// Starts the catalog service: reads furniture stores in the background and serves what it found.
//   npm run catalog                         run the service
//   npm run catalog:scrape                  read every store once, print what happened, and stop
//   npm run catalog:scrape -- --source x    read one store
import { createApi } from "./api.ts";
import { loadConfig, loadSources, isLoopback, type Source } from "./config.ts";
import { CatalogDb } from "./db.ts";
import { createFetcher } from "./http.ts";
import { consoleLogger as log } from "./log.ts";
import { Scheduler } from "./scheduler.ts";
import { scrapeSource } from "./scraper.ts";
import { startServer } from "./server.ts";

const args = process.argv.slice(2);
const once = args.includes("--once");
const only = args.includes("--source") ? args[args.indexOf("--source") + 1] : undefined;

const config = loadConfig();
const sources = loadSources(config.sourcesPath);
if (only && !sources.some((s) => s.id === only)) {
  console.error(`No source called "${only}". The list has: ${sources.map((s) => s.id).join(", ")}.`);
  process.exit(2);
}

const db = new CatalogDb(config.databasePath);
db.failInterruptedRuns(new Date().toISOString());

const stopping = new AbortController();
const readStore = (source: Source) =>
  scrapeSource(source, {
    db,
    // A fresh fetcher for each run means robots.txt is read again, so a store's changes are noticed.
    http: createFetcher({ userAgent: config.userAgent, delayMs: config.requestDelayMs, signal: stopping.signal }),
    log,
    signal: stopping.signal,
  });

if (once) {
  let failed = false;
  for (const source of sources.filter((s) => s.enabled && (!only || s.id === only))) {
    const run = await readStore(source);
    if (run.status !== "success") failed = true;
  }
  db.close();
  process.exit(failed ? 1 : 0);
}

const scheduler = config.schedule ? new Scheduler({ db, sources, refreshMs: config.refreshMs, retryMs: config.retryMs, run: readStore, log }) : null;
const api = createApi({ db, sources, scheduler, token: config.token, loopbackOnly: isLoopback(config.host) });
const server = await startServer(api, { host: config.host, port: config.port, log });

log.info(`Catalog service listening on http://${config.host}:${config.port} with ${db.productCount()} products saved.`);
if (!config.token) log.info("No CATALOG_API_TOKEN is set. That is fine while it only listens on this computer.");
if (scheduler) {
  const enabled = sources.filter((s) => s.enabled).length;
  log.info(`Reading ${enabled} stores in the background, each at least every ${(config.refreshMs / 3_600_000).toFixed(1)} hours.`);
  scheduler.start();
} else {
  log.info("The scheduler is off. Serving what is saved, without reading any store.");
}

let shuttingDown = false;
async function shutDown(signal: string) {
  if (shuttingDown) return;
  shuttingDown = true;
  log.info(`Got ${signal}. Finishing up.`);
  stopping.abort();
  server.close();
  server.closeIdleConnections();
  await scheduler?.stop();
  db.close();
  process.exit(0);
}
process.on("SIGINT", () => void shutDown("SIGINT"));
process.on("SIGTERM", () => void shutDown("SIGTERM"));
