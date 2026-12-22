import type { Pool } from "./database.ts";
import type { PublishedProduct } from "./types.ts";

/** Everything the API reads, plus the one thing it may write: a request to refresh a store. */

export type SortOrder = "relevance" | "newest" | "price_asc" | "price_desc" | "name";

export type ProductQuery = {
  categories?: string[];
  sources?: string[];
  search?: string;
  currency?: string;
  minPriceCents?: number;
  maxPriceCents?: number;
  maxWidthCm?: number;
  maxDepthCm?: number;
  maxHeightCm?: number;
  inStock?: boolean;
  sort: SortOrder;
  limit: number;
  offset: number;
};

export type StoredProduct = {
  id: string;
  source: string;
  listed: boolean;
  published: PublishedProduct;
  firstSeenAt: Date;
  updatedAt: Date;
};

export type FoundProduct = {
  matchingVariantIds: string[];
} & StoredProduct;

export type SourceStatus = {
  id: string;
  name: string;
  type: string;
  base_url: string;
  enabled: boolean;
  running: boolean;
  next_run_at: Date;
  last_success_at: Date | null;
  last_run: {
    startedAt: string;
    finishedAt: string | null;
    status: "running" | "success" | "partial" | "failed";
    seen: number;
    saved: number;
    skipped: number;
    archived: number;
    sized: number;
    error: string | null;
  } | null;
  states: Record<string, number>;
  reasons: Record<string, number>;
};

const ORDER: Record<SortOrder, string> = {
  relevance: "rank DESC, p.first_seen_at DESC, p.id",
  newest: "p.first_seen_at DESC, p.id",
  price_asc: "m.min_price ASC NULLS LAST, p.id",
  price_desc: "m.max_price DESC NULLS LAST, p.id",
  name: "lower(p.title), p.id",
};

type ProductRow = {
  id: string;
  source_id: string;
  state: string;
  published: PublishedProduct;
  first_seen_at: Date;
  updated_at: Date;
};

const toStored = (row: ProductRow): StoredProduct => ({
  id: row.id,
  source: row.source_id,
  listed: row.state === "published",
  published: row.published,
  firstSeenAt: row.first_seen_at,
  updatedAt: row.updated_at,
});

export class ReadStore {
  private readonly pool: Pool;

  constructor(pool: Pool) {
    this.pool = pool;
  }

  async ping() {
    await this.pool.query("SELECT 1");
  }

  /** Published products with at least one option that meets every size, price and stock condition by itself. */
  async query(q: ProductQuery): Promise<{ items: FoundProduct[]; total: number }> {
    const params: unknown[] = [];
    const param = (value: unknown) => `$${params.push(value)}`;
    const product = ["p.state = 'published'"];
    const variant = ["v.product_id = p.id", "v.active", "v.placeable"];

    if (q.categories) {
      product.push(`p.category = ANY(${param(q.categories)})`);
    }
    if (q.sources) {
      product.push(`p.source_id = ANY(${param(q.sources)})`);
    }
    if (q.currency) {
      variant.push(`v.currency = ${param(q.currency)}`);
    }
    if (q.minPriceCents !== undefined) {
      variant.push(`v.price_cents >= ${param(q.minPriceCents)}`);
    }
    if (q.maxPriceCents !== undefined) {
      variant.push(`v.price_cents <= ${param(q.maxPriceCents)}`);
    }
    if (q.maxWidthCm !== undefined) {
      variant.push(`v.width_cm <= ${param(q.maxWidthCm)}`);
    }
    if (q.maxDepthCm !== undefined) {
      variant.push(`v.depth_cm <= ${param(q.maxDepthCm)}`);
    }
    if (q.maxHeightCm !== undefined) {
      variant.push(`v.height_cm <= ${param(q.maxHeightCm)}`);
    }
    if (q.inStock !== undefined) {
      variant.push(`v.in_stock = ${param(q.inStock)}`);
    }
    let rank = "0";
    if (q.search) {
      const words = `websearch_to_tsquery('english', ${param(q.search)})`;
      product.push(`p.search @@ ${words}`);
      rank = `ts_rank(p.search, ${words})`;
    }

    const from = `FROM products p JOIN LATERAL (
        SELECT array_agg(v.id ORDER BY v.position) AS ids, min(v.price_cents) AS min_price, max(v.price_cents) AS max_price
        FROM product_variants v WHERE ${variant.join(" AND ")}
      ) m ON m.ids IS NOT NULL WHERE ${product.join(" AND ")}`;
    const count = this.pool.query<{ n: number }>(`SELECT count(*)::int AS n ${from}`, [...params]);
    const page = this.pool.query<ProductRow & { ids: string[] }>(
      `SELECT p.id, p.source_id, p.state, p.published, p.first_seen_at, p.updated_at, m.ids, ${rank} AS rank ${from} ORDER BY ${ORDER[q.sort]} LIMIT ${param(q.limit)} OFFSET ${param(q.offset)}`,
      params,
    );
    const [{ rows: totals }, { rows }] = await Promise.all([count, page]);
    return { items: rows.map((row) => ({ ...toStored(row), matchingVariantIds: row.ids })), total: totals[0]!.n };
  }

  /** Any product that was ever published, whether or not it is still for sale. */
  async get(id: string): Promise<StoredProduct | null> {
    const { rows } = await this.pool.query<ProductRow>(
      "SELECT id, source_id, state, published, first_seen_at, updated_at FROM products WHERE id = $1 AND published IS NOT NULL",
      [id],
    );
    return rows[0] ? toStored(rows[0]) : null;
  }

  async categoryCounts(): Promise<Map<string, number>> {
    const { rows } = await this.pool.query<{ category: string; n: number }>(
      "SELECT category, count(*)::int AS n FROM products WHERE state = 'published' GROUP BY category",
    );
    return new Map(rows.map((r) => [r.category, r.n]));
  }

  async sources(): Promise<SourceStatus[]> {
    const { rows } = await this.pool.query<SourceStatus>(`
      SELECT s.id, s.name, s.type, s.base_url, s.enabled, s.next_run_at, coalesce(s.lease_expires_at > now(), false) AS running,
        (SELECT max(finished_at) FROM scrape_runs WHERE source_id = s.id AND status = 'success') AS last_success_at,
        (SELECT jsonb_build_object('startedAt', r.started_at, 'finishedAt', r.finished_at, 'status', r.status, 'seen', r.seen, 'saved', r.saved,
           'skipped', r.skipped, 'archived', r.archived, 'sized', r.sized, 'error', r.error)
         FROM scrape_runs r WHERE r.source_id = s.id ORDER BY r.id DESC LIMIT 1) AS last_run,
        (SELECT coalesce(jsonb_object_agg(state, n), '{}') FROM (SELECT state, count(*) AS n FROM products WHERE source_id = s.id GROUP BY state) c) AS states,
        (SELECT coalesce(jsonb_object_agg(reason, n), '{}') FROM (
           SELECT reason, count(*) AS n FROM products, unnest(staging_reasons) AS reason WHERE source_id = s.id AND state = 'staged' GROUP BY reason) c) AS reasons
      FROM sources s ORDER BY s.id`);
    return rows;
  }

  /** Asks the workers to read a store, or all of them, as soon as they can. */
  async requestRefresh(sourceId?: string): Promise<string[]> {
    const { rows } = await this.pool.query<{ id: string }>(
      "UPDATE sources SET refresh_requested_at = coalesce(refresh_requested_at, now()) WHERE enabled AND ($1::text IS NULL OR id = $1) RETURNING id",
      [sourceId ?? null],
    );
    return rows.map((r) => r.id).sort();
  }
}
