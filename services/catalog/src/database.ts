import { readdirSync, readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";

import pg from "pg";

/** Connections to PostgreSQL, and the numbered SQL files that bring its tables up to date. */

export type Pool = pg.Pool;
export type Client = pg.PoolClient;
export type Queryable = Pick<pg.Pool, "query">;

const MIGRATIONS = fileURLToPath(new URL("../migrations/", import.meta.url));
/** Any number, as long as everyone who migrates this database uses the same one. */
const MIGRATION_LOCK = 4_100_001;

export function openPool(connectionString: string, max = 10): Pool {
  const pool = new pg.Pool({ connectionString, max, connectionTimeoutMillis: 10_000 });
  // A connection that breaks while idle is replaced on next use. Without a listener it would end the process.
  pool.on("error", () => {});
  return pool;
}

export async function transaction<T>(pool: Pool, work: (client: Client) => Promise<T>): Promise<T> {
  const client = await pool.connect();
  let broken: Error | undefined;
  try {
    await client.query("BEGIN");
    const result = await work(client);
    await client.query("COMMIT");
    return result;
  } catch (error) {
    await client.query("ROLLBACK").catch((error_: Error) => (broken = error_));
    throw error;
  } finally {
    client.release(broken);
  }
}

const migrationFiles = () =>
  readdirSync(MIGRATIONS)
    .filter((name) => /^\d+_.+\.sql$/.test(name))
    .sort()
    .map((name) => ({ name, version: Number.parseInt(name, 10) }));

/** Runs the migrations that haven't been run. Safe to call from several processes at once. */
export async function migrate(pool: Pool): Promise<string[]> {
  return transaction(pool, async (client) => {
    await client.query("SELECT pg_advisory_xact_lock($1)", [MIGRATION_LOCK]);
    await client.query(
      "CREATE TABLE IF NOT EXISTS schema_migrations (version INTEGER PRIMARY KEY, name TEXT NOT NULL, applied_at TIMESTAMPTZ NOT NULL DEFAULT now())",
    );
    const { rows } = await client.query<{ version: number }>("SELECT version FROM schema_migrations");
    const done = new Set(rows.map((row) => row.version));
    const applied: string[] = [];
    for (const { name, version } of migrationFiles()) {
      if (done.has(version)) {
        continue;
      }
      await client.query(readFileSync(`${MIGRATIONS}${name}`, "utf8"));
      await client.query("INSERT INTO schema_migrations (version, name) VALUES ($1, $2)", [version, name]);
      applied.push(name);
    }
    return applied;
  });
}

/** Stops a process from starting against tables it doesn't understand. */
export async function assertMigrated(pool: Pool) {
  const { rows } = await pool.query<{ exists: string | null }>(
    "SELECT to_regclass('schema_migrations')::text AS exists",
  );
  const current = rows[0]?.exists
    ? Number((await pool.query("SELECT coalesce(max(version), 0) AS v FROM schema_migrations")).rows[0].v)
    : 0;
  const wanted = migrationFiles().at(-1)?.version ?? 0;
  if (current < wanted) {
    throw new Error(
      `The database is at version ${current} and this service needs ${wanted}. Run "npm run migrate" first.`,
    );
  }
}
