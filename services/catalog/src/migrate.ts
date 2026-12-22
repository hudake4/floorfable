import { transaction } from "./database.ts";
import type { Client, Pool } from "./database.ts";
import { inTurn } from "./in-turn.ts";
import { MIGRATIONS } from "./migrations/index.ts";
import type { Migration } from "./migrations/migration.ts";

const MIGRATION_LOCK = 4_100_001;

export async function migrate(pool: Pool): Promise<string[]> {
  return transaction(pool, async (client) => {
    await client.query("SELECT pg_advisory_xact_lock($1)", [MIGRATION_LOCK]);
    await client.query(
      "CREATE TABLE IF NOT EXISTS schema_migrations (version INTEGER PRIMARY KEY, name TEXT NOT NULL, applied_at TIMESTAMPTZ NOT NULL DEFAULT now())",
    );
    const { rows } = await client.query<{ version: number }>("SELECT version FROM schema_migrations");
    const done = new Set(rows.map(({ version }) => version));
    const missing = MIGRATIONS.filter(({ version }) => !done.has(version));
    return inTurn(missing, async (migration) => apply(client, migration));
  });
}

export async function assertMigrated(pool: Pool): Promise<void> {
  const current = await currentVersion(pool);
  const wanted = MIGRATIONS.at(-1)?.version ?? 0;
  if (current < wanted) {
    throw new Error(
      `The database is at version ${current} and this service needs ${wanted}. Run "npm run migrate" first.`,
    );
  }
}

async function apply(client: Client, { version, name, sql }: Migration): Promise<string> {
  await client.query(sql);
  await client.query("INSERT INTO schema_migrations (version, name) VALUES ($1, $2)", [version, name]);
  return name;
}

async function currentVersion(pool: Pool): Promise<number> {
  const table = await pool.query<{ name: string | null }>("SELECT to_regclass('schema_migrations')::text AS name");
  if ((table.rows[0]?.name ?? null) === null) {
    return 0;
  }
  const { rows } = await pool.query<{ version: number }>(
    "SELECT coalesce(max(version), 0) AS version FROM schema_migrations",
  );
  return rows[0]?.version ?? 0;
}
