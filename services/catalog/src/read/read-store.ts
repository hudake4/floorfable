import type { Pool } from "../database.ts";
import { itemAt } from "../item-at.ts";
import type { PublishedProduct } from "../types.ts";
import { searchSql } from "./search-sql.ts";
import type { CatalogReader, FoundProducts, ProductQuery, SourceStatus, StoredProduct } from "./types.ts";

type ProductRow = {
  id: string;
  source_id: string;
  state: string;
  published: PublishedProduct;
  first_seen_at: Date;
  updated_at: Date;
};

export class ReadStore implements CatalogReader {
  private readonly pool: Pool;

  constructor(pool: Pool) {
    this.pool = pool;
  }

  async ping(): Promise<void> {
    await this.pool.query("SELECT 1");
  }

  async query(query: ProductQuery): Promise<FoundProducts> {
    const { count, countValues, page, pageValues } = searchSql(query);
    const [totals, found] = await Promise.all([
      this.pool.query<{ total: number }>(count, countValues),
      this.pool.query<ProductRow & { ids: string[] }>(page, pageValues),
    ]);
    return {
      items: found.rows.map((row) => ({ ...toStored(row), matchingVariantIds: row.ids })),
      total: itemAt(totals.rows, 0).total,
    };
  }

  async get(id: string): Promise<StoredProduct | null> {
    const { rows } = await this.pool.query<ProductRow>(
      "SELECT id, source_id, state, published, first_seen_at, updated_at FROM products WHERE id = $1 AND published IS NOT NULL",
      [id],
    );
    const [row] = rows;
    return row ? toStored(row) : null;
  }

  async categoryCounts(): Promise<Map<string, number>> {
    const { rows } = await this.pool.query<{ category: string; total: number }>(
      "SELECT category, count(*)::int AS total FROM products WHERE state = 'published' GROUP BY category",
    );
    return new Map(rows.map(({ category, total }) => [category, total]));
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

  async requestRefresh(sourceId?: string): Promise<string[]> {
    const { rows } = await this.pool.query<{ id: string }>(
      "UPDATE sources SET refresh_requested_at = coalesce(refresh_requested_at, now()) WHERE enabled AND ($1::text IS NULL OR id = $1) RETURNING id",
      [sourceId ?? null],
    );
    return rows.map(({ id }) => id).toSorted();
  }
}

function toStored(row: ProductRow): StoredProduct {
  return {
    id: row.id,
    source: row.source_id,
    listed: row.state === "published",
    published: row.published,
    firstSeenAt: row.first_seen_at,
    updatedAt: row.updated_at,
  };
}
