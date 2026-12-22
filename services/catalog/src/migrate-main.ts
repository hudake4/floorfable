import { loadDatabaseUrl } from "./config.ts";
import { migrate, openPool } from "./database.ts";
import { consoleLogger as log } from "./log.ts";

const pool = openPool(loadDatabaseUrl(), 1);
try {
  const applied = await migrate(pool);
  log.info(applied.length > 0 ? `Applied ${applied.join(", ")}.` : "The database is up to date.");
} finally {
  await pool.end();
}
