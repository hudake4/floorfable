import { once } from "node:events";

import { MemoryCache } from "../cache.ts";
import { isLoopback, loadApiConfig } from "../config.ts";
import { openPool } from "../database.ts";
import { consoleLogger as log } from "../log.ts";
import { assertMigrated } from "../migrate.ts";
import { ReadStore } from "../read/read-store.ts";
import { closeServer, startServer } from "../server.ts";
import { stopSignal } from "../shutdown.ts";
import { createApi } from "./create-api.ts";

export async function runApi(): Promise<void> {
  const { host, port, databaseUrl, ...settings } = loadApiConfig();
  const pool = openPool(databaseUrl);
  const stop = stopSignal(log);
  await assertMigrated(pool);
  const store = new ReadStore(pool);
  const api = createApi({ ...settings, store, cache: new MemoryCache(), loopbackOnly: isLoopback(host), log });
  const server = await startServer(api, { host, port, log });
  log.info(`Catalog API listening on http://${host}:${port}.`);
  if (!stop.aborted) {
    await once(stop, "abort");
  }
  await closeServer(server);
  await pool.end();
}
