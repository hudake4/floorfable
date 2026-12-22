import { loadDatabaseUrl } from "./config.ts";
import { openPool } from "./database.ts";
import { consoleLogger as log } from "./log.ts";
import { migrate } from "./migrate.ts";

export async function runMigrations(): Promise<void> {
  const pool = openPool(loadDatabaseUrl(), 1);
  try {
    const applied = await migrate(pool);
    log.info(applied.length > 0 ? `Applied ${applied.join(", ")}.` : "The database is up to date.");
  } finally {
    await pool.end();
  }
}
