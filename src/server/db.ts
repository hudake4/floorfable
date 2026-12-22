import { mkdir } from "node:fs/promises";
import path from "node:path";
import { DatabaseSync } from "node:sqlite";

import { z } from "zod";

import { dataFolder } from "./env.ts";

const MIGRATIONS = [
  `
  CREATE TABLE users (
    id TEXT PRIMARY KEY NOT NULL,
    name TEXT NOT NULL,
    email TEXT NOT NULL UNIQUE,
    emailVerified INTEGER NOT NULL,
    image TEXT,
    createdAt DATE NOT NULL,
    updatedAt DATE NOT NULL
  );
  CREATE TABLE sessions (
    id TEXT PRIMARY KEY NOT NULL,
    expiresAt DATE NOT NULL,
    token TEXT NOT NULL UNIQUE,
    createdAt DATE NOT NULL,
    updatedAt DATE NOT NULL,
    ipAddress TEXT,
    userAgent TEXT,
    userId TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE
  );
  CREATE INDEX sessions_by_user ON sessions(userId);
  CREATE TABLE accounts (
    id TEXT PRIMARY KEY NOT NULL,
    accountId TEXT NOT NULL,
    providerId TEXT NOT NULL,
    userId TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
    accessToken TEXT,
    refreshToken TEXT,
    idToken TEXT,
    accessTokenExpiresAt DATE,
    refreshTokenExpiresAt DATE,
    scope TEXT,
    password TEXT,
    createdAt DATE NOT NULL,
    updatedAt DATE NOT NULL
  );
  CREATE INDEX accounts_by_user ON accounts(userId);
  CREATE TABLE verifications (
    id TEXT PRIMARY KEY NOT NULL,
    identifier TEXT NOT NULL,
    value TEXT NOT NULL,
    expiresAt DATE NOT NULL,
    createdAt DATE NOT NULL,
    updatedAt DATE NOT NULL
  );
  CREATE INDEX verifications_by_identifier ON verifications(identifier);
  CREATE TABLE rate_limits (
    id TEXT PRIMARY KEY NOT NULL,
    key TEXT NOT NULL UNIQUE,
    count INTEGER NOT NULL,
    lastRequest BIGINT NOT NULL
  );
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
  `
  CREATE TABLE password_tries (
    person TEXT PRIMARY KEY NOT NULL,
    count INTEGER NOT NULL,
    since INTEGER NOT NULL
  );
  CREATE INDEX password_tries_by_age ON password_tries(since);
  `,
  `
  DELETE FROM sessions WHERE userId IN (SELECT id FROM users WHERE emailVerified = 0);
  `,
];

const versionSchema = z.object({ user_version: z.number() });
const openDatabases = new Map<string, Promise<DatabaseSync>>();

export async function db(): Promise<DatabaseSync> {
  const folder = dataFolder();
  const database = openDatabases.get(folder) ?? openDatabase(folder);
  openDatabases.set(folder, database);
  try {
    return await database;
  } catch (error) {
    openDatabases.delete(folder);
    throw error;
  }
}

export async function closeDatabases(): Promise<void> {
  const databases = await Promise.all(openDatabases.values());
  openDatabases.clear();
  for (const database of databases) {
    database.close();
  }
}

async function openDatabase(folder: string): Promise<DatabaseSync> {
  await mkdir(folder, { recursive: true });
  const database = new DatabaseSync(path.join(folder, "floorfable.db"));
  database.exec("PRAGMA busy_timeout = 5000; PRAGMA journal_mode = WAL; PRAGMA foreign_keys = ON;");
  migrate(database);
  return database;
}

function migrate(database: DatabaseSync): void {
  if (versionOf(database) >= MIGRATIONS.length) {
    return;
  }
  database.exec("BEGIN IMMEDIATE");
  try {
    for (const migration of MIGRATIONS.slice(versionOf(database))) {
      database.exec(migration);
    }
    database.exec(`PRAGMA user_version = ${MIGRATIONS.length}`);
    database.exec("COMMIT");
  } catch (error) {
    database.exec("ROLLBACK");
    throw error;
  }
}

function versionOf(database: DatabaseSync): number {
  return versionSchema.parse(database.prepare("PRAGMA user_version").get()).user_version;
}
