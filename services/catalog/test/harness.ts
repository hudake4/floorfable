import { randomUUID } from "node:crypto";

import sharp from "sharp";
import { inject } from "vitest";

import type { Adapter } from "../src/adapters/types.ts";
import { createApi } from "../src/api.ts";
import type { ApiOptions } from "../src/api.ts";
import { MemoryCache } from "../src/cache.ts";
import type { Source } from "../src/config.ts";
import { migrate, openPool } from "../src/database.ts";
import type { Pool } from "../src/database.ts";
import type { HttpClient } from "../src/http.ts";
import { mirrorPending } from "../src/images.ts";
import { IngestStore } from "../src/ingest-store.ts";
import { silentLogger } from "../src/log.ts";
import { ReadStore } from "../src/read-store.ts";
import type { ImageStorage } from "../src/storage.ts";
import { fakeHttp, source } from "../src/testing.ts";
import type { RawProduct } from "../src/types.ts";
import { Worker } from "../src/worker.ts";
import type { WorkerOptions } from "../src/worker.ts";

export const IMAGE_BASE = "https://pictures.test/catalog";
export const timing = { refreshMs: 6 * 3_600_000, retryMs: 30 * 60_000 };

export async function createDatabase(): Promise<{ pool: Pool; url: string; drop: () => Promise<void> }> {
  const admin = openPool(inject("adminUrl"), 1);
  const name = `catalog_${randomUUID().replaceAll("-", "")}`;
  await admin.query(`CREATE DATABASE ${name}`);
  const url = new URL(inject("adminUrl"));
  url.pathname = `/${name}`;
  const pool = openPool(url.href);
  await migrate(pool);
  return {
    pool,
    url: url.href,
    drop: async () => {
      await pool.end();
      await admin.query(`DROP DATABASE ${name} WITH (FORCE)`);
      await admin.end();
    },
  };
}

export class MemoryStorage implements ImageStorage {
  readonly objects = new Map<string, { body: Buffer; contentType: string }>();
  async put(key: string, body: Buffer, contentType: string) {
    this.objects.set(key, { body, contentType });
  }
}

export const picture = async (color = "#884422", width = 640, height = 480) =>
  sharp({ create: { width, height, channels: 3, background: color } })
    .jpeg()
    .toBuffer();

export const raw = (externalId: string, overrides: Partial<RawProduct> = {}): RawProduct => ({
  externalId,
  url: `https://shop.test/products/${externalId}`,
  title: `Thatcher Sofa ${externalId}`,
  brand: "Shop",
  description: '<p>A deep, comfy sofa.</p><p>Overall: 84"W x 36"D x 32"H</p>',
  productType: "Sofa",
  images: [`https://cdn.test/${externalId}.jpg`],
  variants: [{ externalId: "v1", title: "Default Title", sku: `sku-${externalId}`, price: "1000.00", available: true }],
  ...overrides,
});

/** An adapter that lists what it is told to, and ends the way it is told to. */
export const listing = (
  products: RawProduct[],
  end: { complete?: boolean; reason?: string; stillListed?: string[]; error?: Error } = {},
): { shopify: Adapter } => ({
  async *shopify() {
    yield* products;
    if (end.error) throw end.error;
    return { complete: end.complete ?? true, reason: end.reason, stillListed: end.stillListed ?? [] };
  },
});

export async function createWorld(sources: Source[] = [source({ imageRightsConfirmed: true })]) {
  const database = await createDatabase();
  const { pool } = database;
  const store = new IngestStore(pool);
  const storage = new MemoryStorage();
  const web: Record<string, Buffer | Error> = {};
  const fallback = await picture();
  const http: HttpClient = {
    ...fakeHttp({}),
    async download(url) {
      const found = web[url] ?? fallback;
      if (found instanceof Error) {
        throw found;
      }
      return { status: 200, ok: true, bytes: found, url };
    },
  };
  await store.syncSources(sources, false);
  const stop = new AbortController();

  const worker = (overrides: Partial<WorkerOptions> = {}) =>
    new Worker({
      store,
      sources,
      owner: randomUUID(),
      concurrency: 1,
      leaseMs: 60_000,
      timing,
      rugHeightCm: null,
      createHttp: () => http,
      log: silentLogger,
      signal: stop.signal,
      idleMs: 20,
      ...overrides,
    });

  return {
    ...database,
    store,
    storage,
    web,
    worker,
    read: new ReadStore(pool),
    /** One reading of a store that lists these products. */
    scrape: async (
      products: RawProduct[],
      end?: Parameters<typeof listing>[1],
      overrides: Partial<WorkerOptions> = {},
    ) =>
      (await worker({ adapters: listing(products, end), ...overrides }).runNext({
        sourceId: sources[0]!.id,
        evenIfNotDue: true,
      }))!,
    mirror: async () => {
      while ((await mirrorPending({ pool, http, storage, log: silentLogger })).claimed > 0) {}
    },
    api: (overrides: Partial<ApiOptions> = {}) => {
      const handle = createApi({
        store: new ReadStore(pool),
        cache: new MemoryCache(),
        cacheTtlMs: 0,
        staleAfterMs: 86_400_000,
        imageBaseUrl: IMAGE_BASE,
        token: null,
        loopbackOnly: false,
        log: silentLogger,
        ...overrides,
      });
      return async (path: string, init?: RequestInit) => {
        const response = await handle(new Request(`http://localhost${path}`, init));
        const text = await response.text();
        return { status: response.status, headers: response.headers, body: text ? JSON.parse(text) : null };
      };
    },
    state: async (id: string) =>
      (await pool.query("SELECT state, staging_reasons AS reasons FROM products WHERE id = $1", [id])).rows[0] as
        | { state: string; reasons: string[] }
        | undefined,
  };
}

export type World = Awaited<ReturnType<typeof createWorld>>;
