import { mkdirSync } from "node:fs";
import path from "node:path";
import { DatabaseSync, type SQLInputValue } from "node:sqlite";
import type { Dimensions, DimensionSource, ProductRecord, Variant } from "./types.ts";

/**
 * The catalog's memory. Scraping fills it in the background and the API only ever reads from it, so a visitor
 * never waits for a store. It lives in one file, so it is still warm after a restart.
 */

const SCHEMA_VERSION = 1;

const SCHEMA = `
CREATE TABLE products (
  id TEXT PRIMARY KEY,
  source TEXT NOT NULL,
  external_id TEXT NOT NULL,
  url TEXT NOT NULL,
  title TEXT NOT NULL,
  brand TEXT,
  description TEXT,
  category TEXT NOT NULL,
  price_cents INTEGER,
  price_max_cents INTEGER,
  compare_at_cents INTEGER,
  currency TEXT NOT NULL,
  in_stock INTEGER NOT NULL,
  width_cm REAL,
  depth_cm REAL,
  height_cm REAL,
  dimensions_source TEXT,
  images TEXT NOT NULL,
  variants TEXT NOT NULL,
  content_hash TEXT NOT NULL,
  active INTEGER NOT NULL DEFAULT 1,
  first_seen_at TEXT NOT NULL,
  last_seen_at TEXT NOT NULL,
  updated_at TEXT NOT NULL,
  detail_checked_at TEXT
);
CREATE INDEX products_category ON products (active, category);
CREATE INDEX products_source ON products (source, active);
CREATE INDEX products_price ON products (active, price_cents);

CREATE TABLE scrape_runs (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  source TEXT NOT NULL,
  started_at TEXT NOT NULL,
  finished_at TEXT,
  status TEXT NOT NULL,
  seen INTEGER NOT NULL DEFAULT 0,
  saved INTEGER NOT NULL DEFAULT 0,
  skipped INTEGER NOT NULL DEFAULT 0,
  deactivated INTEGER NOT NULL DEFAULT 0,
  sized INTEGER NOT NULL DEFAULT 0,
  error TEXT
);
CREATE INDEX scrape_runs_source ON scrape_runs (source, id);
`;

export interface StoredProduct extends ProductRecord {
  active: boolean;
  firstSeenAt: string;
  lastSeenAt: string;
  updatedAt: string;
}

export type RunStatus = "running" | "success" | "partial" | "failed";

export interface RunRecord {
  id: number;
  source: string;
  startedAt: string;
  finishedAt: string | null;
  status: RunStatus;
  /** Products the store listed. */
  seen: number;
  /** Products that were furniture and were saved. */
  saved: number;
  /** Products left out because they weren't furniture. */
  skipped: number;
  /** Products no longer listed, now hidden. */
  deactivated: number;
  /** Products whose size was found on their own page. */
  sized: number;
  error: string | null;
}

export type SortOrder = "newest" | "price_asc" | "price_desc" | "name";

export interface ProductQuery {
  categories?: string[];
  sources?: string[];
  /** Words to look for in the title, brand and category. Every word has to be found. */
  search?: string;
  currency?: string;
  minPriceCents?: number;
  maxPriceCents?: number;
  /** Only products whose size is known and no bigger than this. */
  maxWidthCm?: number;
  maxDepthCm?: number;
  maxHeightCm?: number;
  inStock?: boolean;
  /** Only products whose width and depth are both known. */
  hasDimensions?: boolean;
  sort?: SortOrder;
  limit: number;
  offset: number;
}

const ORDER: Record<SortOrder, string> = {
  newest: "first_seen_at DESC, id",
  price_asc: "price_cents IS NULL, price_cents ASC, id",
  price_desc: "price_cents IS NULL, price_cents DESC, id",
  name: "title COLLATE NOCASE, id",
};

type Row = Record<string, string | number | null | bigint | Uint8Array>;

const escapeLike = (text: string) => text.replace(/[\\%_]/g, (c) => `\\${c}`);

function toStored(row: Row): StoredProduct {
  const number = (key: string) => (row[key] === null ? null : Number(row[key]));
  return {
    id: row.id as string,
    source: row.source as string,
    externalId: row.external_id as string,
    url: row.url as string,
    title: row.title as string,
    brand: row.brand as string | null,
    description: row.description as string | null,
    category: row.category as string,
    priceCents: number("price_cents"),
    priceMaxCents: number("price_max_cents"),
    compareAtCents: number("compare_at_cents"),
    currency: row.currency as string,
    inStock: row.in_stock === 1,
    dimensions: { widthCm: number("width_cm"), depthCm: number("depth_cm"), heightCm: number("height_cm") },
    dimensionsSource: row.dimensions_source as DimensionSource | null,
    images: JSON.parse(row.images as string) as string[],
    variants: JSON.parse(row.variants as string) as Variant[],
    contentHash: row.content_hash as string,
    active: row.active === 1,
    firstSeenAt: row.first_seen_at as string,
    lastSeenAt: row.last_seen_at as string,
    updatedAt: row.updated_at as string,
  };
}

const toRun = (row: Row): RunRecord => ({
  id: Number(row.id),
  source: row.source as string,
  startedAt: row.started_at as string,
  finishedAt: row.finished_at as string | null,
  status: row.status as RunStatus,
  seen: Number(row.seen),
  saved: Number(row.saved),
  skipped: Number(row.skipped),
  deactivated: Number(row.deactivated),
  sized: Number(row.sized),
  error: row.error as string | null,
});

export class CatalogDb {
  private db: DatabaseSync;
  /** Goes up whenever the products change, so anything remembered about them can tell it is out of date. */
  generation = 0;

  constructor(file: string) {
    if (file !== ":memory:") mkdirSync(path.dirname(file), { recursive: true });
    this.db = new DatabaseSync(file);
    this.db.exec("PRAGMA journal_mode = WAL; PRAGMA synchronous = NORMAL; PRAGMA busy_timeout = 5000;");
    const { user_version: version } = this.db.prepare("PRAGMA user_version").get() as { user_version: number };
    if (version > SCHEMA_VERSION) throw new Error(`${file} was made by a newer version of the catalog service.`);
    if (version === 0) {
      this.db.exec(`BEGIN; ${SCHEMA} PRAGMA user_version = ${SCHEMA_VERSION}; COMMIT;`);
    }
  }

  close() {
    this.db.close();
  }

  private all(sql: string, ...params: SQLInputValue[]): Row[] {
    return this.db.prepare(sql).all(...params) as Row[];
  }

  private one(sql: string, ...params: SQLInputValue[]): Row | undefined {
    return this.db.prepare(sql).get(...params) as Row | undefined;
  }

  private transaction<T>(work: () => T): T {
    this.db.exec("BEGIN");
    try {
      const result = work();
      this.db.exec("COMMIT");
      return result;
    } catch (error) {
      this.db.exec("ROLLBACK");
      throw error;
    }
  }

  // ---- Writing products ----

  /** Adds or refreshes products. Sizes found earlier on a product's own page are kept when the listing has none. */
  upsertProducts(records: ProductRecord[], now: string): { added: number; changed: number; unchanged: number } {
    const counts = { added: 0, changed: 0, unchanged: 0 };
    if (records.length === 0) return counts;
    const find = this.db.prepare("SELECT content_hash, active FROM products WHERE id = ?");
    const write = this.db.prepare(`
      INSERT INTO products (id, source, external_id, url, title, brand, description, category, price_cents, price_max_cents, compare_at_cents,
        currency, in_stock, width_cm, depth_cm, height_cm, dimensions_source, images, variants, content_hash, active, first_seen_at, last_seen_at, updated_at)
      VALUES (:id, :source, :external_id, :url, :title, :brand, :description, :category, :price, :price_max, :compare_at,
        :currency, :in_stock, :width, :depth, :height, :dimensions_source, :images, :variants, :hash, 1, :now, :now, :now)
      ON CONFLICT (id) DO UPDATE SET
        url = excluded.url, title = excluded.title, brand = excluded.brand, description = excluded.description, category = excluded.category,
        price_cents = excluded.price_cents, price_max_cents = excluded.price_max_cents, compare_at_cents = excluded.compare_at_cents,
        currency = excluded.currency, in_stock = excluded.in_stock,
        width_cm = COALESCE(excluded.width_cm, width_cm),
        depth_cm = COALESCE(excluded.depth_cm, depth_cm),
        height_cm = COALESCE(excluded.height_cm, height_cm),
        dimensions_source = COALESCE(excluded.dimensions_source, dimensions_source),
        images = excluded.images, variants = excluded.variants,
        updated_at = CASE WHEN content_hash <> excluded.content_hash OR active = 0 THEN excluded.updated_at ELSE updated_at END,
        content_hash = excluded.content_hash, active = 1, last_seen_at = excluded.last_seen_at`);

    this.transaction(() => {
      for (const p of records) {
        const before = find.get(p.id) as { content_hash: string; active: number } | undefined;
        if (!before) counts.added++;
        else if (before.content_hash !== p.contentHash || before.active === 0) counts.changed++;
        else counts.unchanged++;
        write.run({
          id: p.id,
          source: p.source,
          external_id: p.externalId,
          url: p.url,
          title: p.title,
          brand: p.brand,
          description: p.description,
          category: p.category,
          price: p.priceCents,
          price_max: p.priceMaxCents,
          compare_at: p.compareAtCents,
          currency: p.currency,
          in_stock: p.inStock ? 1 : 0,
          width: p.dimensions.widthCm,
          depth: p.dimensions.depthCm,
          height: p.dimensions.heightCm,
          dimensions_source: p.dimensionsSource,
          images: JSON.stringify(p.images),
          variants: JSON.stringify(p.variants),
          hash: p.contentHash,
          now,
        });
      }
    });
    this.generation++;
    return counts;
  }

  /** Hides a store's products that weren't seen since `since`. They stay in the file in case the store brings them back. */
  deactivateUnseen(source: string, since: string): number {
    const { changes } = this.db.prepare("UPDATE products SET active = 0 WHERE source = ? AND active = 1 AND last_seen_at < ?").run(source, since);
    if (changes) this.generation++;
    return Number(changes);
  }

  /** Forgets products that have been gone for a long time. */
  pruneInactive(olderThan: string): number {
    const { changes } = this.db.prepare("DELETE FROM products WHERE active = 0 AND last_seen_at < ?").run(olderThan);
    if (changes) this.generation++;
    return Number(changes);
  }

  // ---- Sizes found on product pages ----

  /** Products with no size yet that haven't been looked at lately, least recently looked at first. */
  productsNeedingSize(source: string, checkedBefore: string, limit: number): { id: string; url: string }[] {
    return this.all(
      `SELECT id, url FROM products
       WHERE source = ? AND active = 1 AND (width_cm IS NULL OR depth_cm IS NULL)
         AND (detail_checked_at IS NULL OR detail_checked_at < ?)
       ORDER BY detail_checked_at IS NOT NULL, detail_checked_at, first_seen_at DESC LIMIT ?`,
      source,
      checkedBefore,
      limit,
    ).map((row) => ({ id: row.id as string, url: row.url as string }));
  }

  /** Records that a product's page was opened, and what sizes it had, if any. */
  saveSize(id: string, size: { dimensions: Dimensions; from: DimensionSource } | null, checkedAt: string) {
    this.db
      .prepare(
        `UPDATE products SET detail_checked_at = :at,
           width_cm = COALESCE(width_cm, :width), depth_cm = COALESCE(depth_cm, :depth), height_cm = COALESCE(height_cm, :height),
           dimensions_source = CASE WHEN :from IS NOT NULL THEN COALESCE(dimensions_source, :from) ELSE dimensions_source END
         WHERE id = :id`,
      )
      .run({
        id,
        at: checkedAt,
        width: size?.dimensions.widthCm ?? null,
        depth: size?.dimensions.depthCm ?? null,
        height: size?.dimensions.heightCm ?? null,
        from: size?.from ?? null,
      });
    if (size) this.generation++;
  }

  // ---- Reading products ----

  get(id: string, { includeInactive = false } = {}): StoredProduct | null {
    const row = this.one(`SELECT * FROM products WHERE id = ? ${includeInactive ? "" : "AND active = 1"}`, id);
    return row ? toStored(row) : null;
  }

  query(q: ProductQuery): { items: StoredProduct[]; total: number } {
    const where: string[] = ["active = 1"];
    const params: SQLInputValue[] = [];
    const add = (clause: string, ...values: SQLInputValue[]) => {
      where.push(clause);
      params.push(...values);
    };
    const among = (column: string, values?: string[]) => {
      if (!values) return;
      // An empty list means "none of these", not "no filter".
      if (values.length === 0) add("0");
      else add(`${column} IN (${values.map(() => "?").join(", ")})`, ...values);
    };

    among("category", q.categories);
    among("source", q.sources);
    if (q.currency) add("currency = ?", q.currency);
    if (q.minPriceCents !== undefined) add("price_cents >= ?", q.minPriceCents);
    if (q.maxPriceCents !== undefined) add("price_cents <= ?", q.maxPriceCents);
    if (q.maxWidthCm !== undefined) add("width_cm <= ?", q.maxWidthCm);
    if (q.maxDepthCm !== undefined) add("depth_cm <= ?", q.maxDepthCm);
    if (q.maxHeightCm !== undefined) add("height_cm <= ?", q.maxHeightCm);
    if (q.inStock !== undefined) add("in_stock = ?", q.inStock ? 1 : 0);
    if (q.hasDimensions) add("width_cm IS NOT NULL AND depth_cm IS NOT NULL");
    for (const word of (q.search ?? "").toLowerCase().split(/\s+/).filter(Boolean).slice(0, 8)) {
      const like = `%${escapeLike(word)}%`;
      add("(title LIKE ? ESCAPE '\\' OR brand LIKE ? ESCAPE '\\' OR category LIKE ? ESCAPE '\\')", like, like, like);
    }

    const clause = where.join(" AND ");
    const total = Number(this.one(`SELECT COUNT(*) AS n FROM products WHERE ${clause}`, ...params)!.n);
    const rows = this.all(`SELECT * FROM products WHERE ${clause} ORDER BY ${ORDER[q.sort ?? "newest"]} LIMIT ? OFFSET ?`, ...params, q.limit, q.offset);
    return { items: rows.map(toStored), total };
  }

  /** How many products each category has, among those currently listed. */
  categoryCounts(): Map<string, number> {
    return new Map(this.all("SELECT category, COUNT(*) AS n FROM products WHERE active = 1 GROUP BY category").map((r) => [r.category as string, Number(r.n)]));
  }

  sourceCounts(): Map<string, number> {
    return new Map(this.all("SELECT source, COUNT(*) AS n FROM products WHERE active = 1 GROUP BY source").map((r) => [r.source as string, Number(r.n)]));
  }

  productCount(): number {
    return Number(this.one("SELECT COUNT(*) AS n FROM products WHERE active = 1")!.n);
  }

  // ---- Runs ----

  startRun(source: string, startedAt: string): number {
    const { lastInsertRowid } = this.db.prepare("INSERT INTO scrape_runs (source, started_at, status) VALUES (?, ?, 'running')").run(source, startedAt);
    return Number(lastInsertRowid);
  }

  finishRun(id: number, result: Pick<RunRecord, "status" | "seen" | "saved" | "skipped" | "deactivated" | "sized" | "error">, finishedAt: string) {
    this.db
      .prepare("UPDATE scrape_runs SET finished_at = ?, status = ?, seen = ?, saved = ?, skipped = ?, deactivated = ?, sized = ?, error = ? WHERE id = ?")
      .run(finishedAt, result.status, result.seen, result.saved, result.skipped, result.deactivated, result.sized, result.error, id);
  }

  /** A run still marked "running" when the service starts was cut off by a crash or a restart. */
  failInterruptedRuns(now: string): number {
    const { changes } = this.db
      .prepare("UPDATE scrape_runs SET status = 'failed', finished_at = ?, error = 'The service stopped before this run finished.' WHERE status = 'running'")
      .run(now);
    return Number(changes);
  }

  lastRun(source: string): RunRecord | null {
    const row = this.one("SELECT * FROM scrape_runs WHERE source = ? ORDER BY id DESC LIMIT 1", source);
    return row ? toRun(row) : null;
  }

  /** The last run that read the whole store. */
  lastSuccess(source: string): RunRecord | null {
    const row = this.one("SELECT * FROM scrape_runs WHERE source = ? AND status = 'success' ORDER BY id DESC LIMIT 1", source);
    return row ? toRun(row) : null;
  }

  /** How many of a store's products are listed right now. */
  activeCount(source: string): number {
    return Number(this.one("SELECT COUNT(*) AS n FROM products WHERE source = ? AND active = 1", source)!.n);
  }

  /** The time the last full read of any store finished. */
  lastRefresh(): string | null {
    const row = this.one("SELECT MAX(finished_at) AS at FROM scrape_runs WHERE status = 'success'");
    return (row?.at as string | null | undefined) ?? null;
  }
}
