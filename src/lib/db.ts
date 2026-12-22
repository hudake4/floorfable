import { mkdirSync } from "node:fs";
import path from "node:path";
import { DatabaseSync } from "node:sqlite";

/**
 * Everything about accounts lives in one SQLite file. Each entry runs once, in order,
 * and the number of entries already run is kept in the file itself. Never edit an
 * entry that has shipped; add a new one.
 */
const MIGRATIONS = [
  `
  CREATE TABLE users (
    id TEXT PRIMARY KEY,
    email TEXT NOT NULL UNIQUE,
    password_hash TEXT NOT NULL,
    created_at INTEGER NOT NULL
  );
  -- Only a fingerprint of each session token is kept, so a copy of this file can't be used to sign in.
  CREATE TABLE sessions (
    token_hash TEXT PRIMARY KEY,
    user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
    expires_at INTEGER NOT NULL
  );
  CREATE INDEX sessions_by_user ON sessions(user_id);
  CREATE TABLE fables (
    id TEXT PRIMARY KEY,
    user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
    title TEXT NOT NULL,
    plan TEXT NOT NULL,
    settings TEXT NOT NULL,
    picture BLOB NOT NULL,
    picture_type TEXT NOT NULL,
    width INTEGER NOT NULL,
    height INTEGER NOT NULL,
    created_at INTEGER NOT NULL,
    updated_at INTEGER NOT NULL
  );
  CREATE INDEX fables_by_user ON fables(user_id, updated_at DESC);
  `,
];

const folder = () => process.env.FLOORFABLE_DATA_DIR ?? path.join(process.cwd(), ".data");

// Next.js may load this file more than once; the connections are shared so they aren't opened twice.
const shared = globalThis as typeof globalThis & { floorfableDatabases?: Map<string, DatabaseSync> };

export function db(): DatabaseSync {
  const open = (shared.floorfableDatabases ??= new Map());
  const dir = folder();
  let found = open.get(dir);
  if (!found) {
    mkdirSync(dir, { recursive: true });
    found = new DatabaseSync(path.join(dir, "floorfable.db"));
    found.exec("PRAGMA journal_mode = WAL; PRAGMA foreign_keys = ON; PRAGMA busy_timeout = 5000;");
    migrate(found);
    open.set(dir, found);
  }
  return found;
}

/** Lets a test delete its folder; Windows won't remove a database that's still open. */
export function closeDatabases() {
  for (const found of shared.floorfableDatabases?.values() ?? []) found.close();
  shared.floorfableDatabases?.clear();
}

function migrate(database: DatabaseSync) {
  const done = () => (database.prepare("PRAGMA user_version").get() as { user_version: number }).user_version;
  if (done() >= MIGRATIONS.length) return;
  // Take the lock first, so two copies of the app starting together don't both run an entry.
  database.exec("BEGIN IMMEDIATE");
  try {
    for (let i = done(); i < MIGRATIONS.length; i++) {
      database.exec(MIGRATIONS[i]!);
      database.exec(`PRAGMA user_version = ${i + 1}`);
    }
    database.exec("COMMIT");
  } catch (error) {
    database.exec("ROLLBACK");
    throw error;
  }
}
