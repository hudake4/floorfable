import type { WorkerConfig } from "../config.ts";
import { openPool } from "../database.ts";
import type { Pool } from "../database.ts";
import { IngestStore } from "../ingest/ingest-store.ts";
import { assertMigrated } from "../migrate.ts";
import type { Source } from "../sources.ts";
import { S3Storage } from "../storage.ts";

export type Services = { pool: Pool; store: IngestStore; storage: S3Storage };

export async function openServices(config: WorkerConfig, sources: readonly Source[]): Promise<Services> {
  const pool = openPool(config.databaseUrl);
  await assertMigrated(pool);
  const store = new IngestStore(pool);
  await store.syncSources(sources, config.mirrorUnconfirmed);
  const storage = new S3Storage(config.storage);
  if (config.storage.manageBucket) {
    await storage.prepareBucket();
  }
  return { pool, store, storage };
}
