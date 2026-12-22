import type { ApiOptions } from "../../src/api/create-api.ts";
import { productListSchema, productResponseSchema } from "../../src/contract.ts";
import type { Product, ProductList } from "../../src/contract.ts";
import type { Pool } from "../../src/database.ts";
import { mirrorPending } from "../../src/images/mirror.ts";
import type { ImageDeps, Mirrored } from "../../src/images/mirror.ts";
import { IngestStore } from "../../src/ingest/ingest-store.ts";
import { ReadStore } from "../../src/read/read-store.ts";
import type { RunResult } from "../../src/scrape/types.ts";
import type { RawProduct } from "../../src/types.ts";
import type { Worker, WorkerOptions } from "../../src/worker/worker.ts";
import { askApi } from "./ask.ts";
import type { Ask } from "./ask.ts";
import { createDatabase } from "./database.ts";
import type { Database } from "./database.ts";
import { listing } from "./listing.ts";
import type { Ending } from "./listing.ts";
import { recordingLog } from "./logs.ts";
import { makeSource } from "./make.ts";
import { MemoryStorage } from "./memory-storage.ts";
import { pictureHost } from "./picture-host.ts";
import type { Pictures } from "./picture-host.ts";
import { createTestWorker } from "./test-worker.ts";

const OPEN_SHOP = makeSource({ imageRightsConfirmed: true });

export type Standing = { state: string; reasons: string[] };

export class World {
  readonly pool: Pool;
  readonly store: IngestStore;
  readonly reader: ReadStore;
  readonly storage = new MemoryStorage();
  readonly pictures: Pictures = new Map();
  private readonly database: Database;

  constructor(database: Database) {
    this.database = database;
    this.pool = database.pool;
    this.store = new IngestStore(database.pool);
    this.reader = new ReadStore(database.pool);
  }

  async drop(): Promise<void> {
    await this.database.drop();
  }

  worker(overrides: Partial<WorkerOptions> = {}): Worker {
    return createTestWorker({ store: this.store, sources: [OPEN_SHOP], ...overrides });
  }

  api(overrides: Partial<ApiOptions> = {}): Ask {
    return askApi(this.reader, overrides);
  }

  async readShop(overrides: Partial<WorkerOptions>): Promise<RunResult> {
    const run = await this.worker(overrides).runNext({ sourceId: OPEN_SHOP.id, evenIfNotDue: true });
    if (!run) {
      throw new Error("Nobody could read the shop.");
    }
    return run;
  }

  async scrape(products: readonly RawProduct[], ending?: Ending): Promise<RunResult> {
    return this.readShop({ adapters: listing(products, ending) });
  }

  async mirror(): Promise<void> {
    const { claimed } = await this.mirrorBatch();
    if (claimed > 0) {
      await this.mirror();
    }
  }

  async mirrorBatch(overrides: Partial<ImageDeps> = {}, limit?: number): Promise<Mirrored> {
    const http = pictureHost(this.pictures);
    return mirrorPending({ pool: this.pool, http, storage: this.storage, log: recordingLog(), ...overrides }, limit);
  }

  async publish(...products: readonly RawProduct[]): Promise<void> {
    await this.scrape(products);
    await this.mirror();
  }

  async search(query = ""): Promise<ProductList> {
    const { body } = await this.api()(`/v1/products${query}`);
    return productListSchema.parse(body);
  }

  async ids(query = ""): Promise<string[]> {
    const { items } = await this.search(query);
    return items.map(({ id }) => id).toSorted();
  }

  async product(id: string): Promise<Product> {
    const { body } = await this.api()(`/v1/products/${id}`);
    return productResponseSchema.parse(body).product;
  }

  async standing(id: string): Promise<Standing | null> {
    const { rows } = await this.pool.query<Standing>(
      "SELECT state, staging_reasons AS reasons FROM products WHERE id = $1",
      [id],
    );
    return rows[0] ?? null;
  }
}

export async function createWorld(): Promise<World> {
  const world = new World(await createDatabase());
  await world.store.syncSources([OPEN_SHOP], false);
  return world;
}
