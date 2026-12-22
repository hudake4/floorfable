// Serves the published catalog. Holds no state, so any number of these can run side by side.
import { once } from "node:events";

import { createApi } from "./api.ts";
import { MemoryCache } from "./cache.ts";
import { isLoopback, loadApiConfig } from "./config.ts";
import { assertMigrated, openPool } from "./database.ts";
import { consoleLogger as log } from "./log.ts";
import { ReadStore } from "./read-store.ts";
import { closeServer, startServer } from "./server.ts";
import { stopSignal } from "./shutdown.ts";

const config = loadApiConfig();
const pool = openPool(config.databaseUrl);
const stop = stopSignal(log);
await assertMigrated(pool);

const { cacheTtlMs, staleAfterMs, imageBaseUrl, token } = config;
const api = createApi({
  store: new ReadStore(pool),
  cache: new MemoryCache(),
  cacheTtlMs,
  staleAfterMs,
  imageBaseUrl,
  token,
  loopbackOnly: isLoopback(config.host),
  log,
});
const server = await startServer(api, { host: config.host, port: config.port, log });
log.info(`Catalog API listening on http://${config.host}:${config.port}.`);

if (!stop.aborted) {
  await once(stop, "abort");
}
// Requests that are under way still need the database, so it goes last.
await closeServer(server);
await pool.end();
