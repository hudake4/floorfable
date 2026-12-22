import type { Source } from "./config.ts";
import { transaction } from "./database.ts";
import type { Client, Pool } from "./database.ts";
import { PARSER_VERSION } from "./dimensions.ts";
import { applyGate } from "./publish.ts";
import type { Dimensions, DimensionSource, ProductRecord } from "./types.ts";

/** Everything the worker writes. The API never uses this file. */

export type RunStatus = "running" | "success" | "partial" | "failed";

/** The right to read one store, held by one worker until it expires. The token goes up each time it changes hands. */
export type Lease = {
  sourceId: string;
  owner: string;
  token: string;
  runId: string;
};

/** Another worker has the store now. Whatever we were about to write is out of date. */
export class LeaseLostError extends Error {
  constructor(sourceId: string) {
    super(`Another worker has taken over ${sourceId}`);
    this.name = "LeaseLostError";
  }
}

export type RunCounts = {
  seen: number;
  saved: number;
  skipped: number;
  archived: number;
  sized: number;
};

export type VariantForSizing = {
  id: string;
  externalId: string;
  sku: string | null;
  title: string | null;
};

export type ProductForSizing = {
  id: string;
  url: string;
  title: string;
  description: string | null;
  category: string | null;
  variants: VariantForSizing[];
};

export type VariantSize = {
  id: string;
  dimensions: Dimensions;
  source: DimensionSource | null;
  heightNominal: boolean;
};

/** After this many complete readings in a row that found far fewer products, the store really did shrink. */
export const SHRINK_CONFIRMATIONS = 3;

export class IngestStore {
  private readonly pool: Pool;

  constructor(pool: Pool) {
    this.pool = pool;
  }

  // ---- Stores, schedule and leases ----

  /** Brings the database's list of stores in line with `sources.json`. Products of stores that left it are archived. */
  async syncSources(sources: Source[], mirrorUnconfirmed: boolean) {
    await transaction(this.pool, async (client) => {
      for (const s of sources) {
        await client.query(
          `INSERT INTO sources (id, name, type, base_url, enabled, mirror_images) VALUES ($1, $2, $3, $4, $5, $6)
           ON CONFLICT (id) DO UPDATE SET name = excluded.name, type = excluded.type, base_url = excluded.base_url,
             next_run_at = CASE WHEN excluded.enabled AND NOT sources.enabled THEN now() ELSE sources.next_run_at END,
             enabled = excluded.enabled, mirror_images = excluded.mirror_images`,
          [s.id, s.name, s.type, s.baseUrl, s.enabled, s.imageRightsConfirmed || mirrorUnconfirmed],
        );
      }
      await client.query("UPDATE sources SET enabled = false WHERE NOT id = ANY($1)", [sources.map((s) => s.id)]);
      await client.query(
        `UPDATE products SET state = 'archived', staging_reasons = '{source-removed}', updated_at = now()
         WHERE state <> 'archived' AND source_id IN (SELECT id FROM sources WHERE NOT enabled)`,
      );
    });
  }

  /**
   * Takes the store that has waited longest, if any is due and nobody else has it. A run left "running" by a worker
   * whose lease ran out is closed here, and only here, so a live run is never mistaken for a dead one.
   */
  async claim(
    owner: string,
    leaseMs: number,
    only?: { sourceId?: string; evenIfNotDue: boolean },
  ): Promise<Lease | null> {
    return transaction(this.pool, async (client) => {
      const { rows } = await client.query<{ id: string; lease_token: string }>(
        `UPDATE sources SET lease_owner = $1, lease_token = lease_token + 1, lease_expires_at = now() + $2 * interval '1 ms', refresh_requested_at = NULL
         WHERE id = (
           SELECT id FROM sources
           WHERE enabled AND (lease_expires_at IS NULL OR lease_expires_at < now())
             AND ($3::text IS NULL OR id = $3) AND ($4 OR next_run_at <= now() OR refresh_requested_at IS NOT NULL)
           ORDER BY refresh_requested_at NULLS LAST, next_run_at LIMIT 1 FOR UPDATE SKIP LOCKED
         ) RETURNING id, lease_token`,
        [owner, leaseMs, only?.sourceId ?? null, only?.evenIfNotDue ?? false],
      );
      const row = rows[0];
      if (!row) {
        return null;
      }
      await client.query(
        "UPDATE scrape_runs SET status = 'failed', finished_at = now(), error = 'The worker stopped before this run finished.' WHERE source_id = $1 AND status = 'running'",
        [row.id],
      );
      const run = await client.query<{ id: string }>("INSERT INTO scrape_runs (source_id) VALUES ($1) RETURNING id", [
        row.id,
      ]);
      return { sourceId: row.id, owner, token: row.lease_token, runId: run.rows[0]!.id };
    });
  }

  /** Extends a lease. False means it is no longer ours. */
  async renew(lease: Lease, leaseMs: number): Promise<boolean> {
    const { rowCount } = await this.pool.query(
      "UPDATE sources SET lease_expires_at = now() + $3 * interval '1 ms' WHERE id = $1 AND lease_token = $2 AND lease_owner IS NOT NULL AND lease_expires_at > now()",
      [lease.sourceId, lease.token, leaseMs],
    );
    return rowCount === 1;
  }

  /** Runs a write only if the lease is still ours, and keeps it ours until the write is done. */
  private async leased<T>(lease: Lease, work: (client: Client) => Promise<T>): Promise<T> {
    return transaction(this.pool, async (client) => {
      const { rowCount } = await client.query(
        "SELECT 1 FROM sources WHERE id = $1 AND lease_token = $2 AND lease_owner IS NOT NULL AND lease_expires_at > now() FOR UPDATE",
        [lease.sourceId, lease.token],
      );
      if (rowCount !== 1) {
        throw new LeaseLostError(lease.sourceId);
      }
      return work(client);
    });
  }

  /** Closes a run, gives the store back and decides when it is next due. */
  async finish(
    lease: Lease,
    status: Exclude<RunStatus, "running">,
    error: string | null,
    counts: RunCounts,
    timing: { refreshMs: number; retryMs: number },
  ) {
    await this.leased(lease, async (client) => {
      await client.query(
        "UPDATE scrape_runs SET finished_at = now(), status = $2, error = $3, seen = $4, saved = $5, skipped = $6, archived = $7, sized = $8 WHERE id = $1",
        [lease.runId, status, error, counts.seen, counts.saved, counts.skipped, counts.archived, counts.sized],
      );
      // A store that keeps failing is asked less and less often, down to its usual pace.
      await client.query(
        `UPDATE sources SET lease_owner = NULL, lease_expires_at = NULL,
           failure_streak = CASE WHEN $2 THEN 0 ELSE failure_streak + 1 END,
           next_run_at = now() + CASE WHEN $2 THEN $3 ELSE least($3, $4 * power(2, least(failure_streak, 10))) END * interval '1 ms'
         WHERE id = $1`,
        [lease.sourceId, status === "success", timing.refreshMs, timing.retryMs],
      );
    });
  }

  // ---- Candidates ----

  /** Adds or refreshes candidates and puts them through the publication gate. */
  async saveProducts(lease: Lease, records: ProductRecord[]) {
    // The same product twice in one statement is an error, and stores do list things twice.
    const unique = [...new Map(records.map((r) => [r.id, r])).values()].sort((a, b) => (a.id < b.id ? -1 : 1));
    if (unique.length === 0) {
      return;
    }
    const ids = unique.map((r) => r.id);

    await this.leased(lease, async (client) => {
      await client.query(
        `INSERT INTO products (id, source_id, external_id, url, title, brand, description, category, search_terms, last_seen_run, detail_checked_at, detail_parser_version)
         SELECT r.id, $2, r."externalId", r.url, r.title, r.brand, r.description, r.category, r."searchTerms", $3,
           CASE WHEN r."fromPage" THEN now() END, CASE WHEN r."fromPage" THEN $4::int END
         FROM jsonb_to_recordset($1::jsonb) AS r(id text, "externalId" text, url text, title text, brand text, description text, category text, "searchTerms" text, "fromPage" boolean)
         ORDER BY r.id
         ON CONFLICT (id) DO UPDATE SET url = excluded.url, title = excluded.title, brand = excluded.brand,
           description = coalesce(excluded.description, products.description),
           category = excluded.category, search_terms = excluded.search_terms, last_seen_run = excluded.last_seen_run, last_seen_at = now(),
           detail_checked_at = coalesce(excluded.detail_checked_at, products.detail_checked_at),
           detail_parser_version = coalesce(excluded.detail_parser_version, products.detail_parser_version),
           state = CASE WHEN products.state = 'archived' THEN 'staged' ELSE products.state END`,
        [JSON.stringify(unique), lease.sourceId, lease.runId, PARSER_VERSION],
      );

      const variants = unique.flatMap((r) =>
        r.variants.map((v, position) => ({
          ...v,
          ...v.dimensions,
          productId: r.id,
          position,
          fromPage: r.fromPage && v.dimensionsSource !== null,
        })),
      );
      // A listing without a full size doesn't erase one found on the product's page. Reading the page again does.
      const keep =
        "(product_variants.from_page AND NOT excluded.from_page AND num_nulls(excluded.width_cm, excluded.depth_cm, excluded.height_cm) > 0)";
      const sizeColumns = [
        "width_cm",
        "depth_cm",
        "height_cm",
        "height_nominal",
        "dimensions_source",
        "from_page",
        "parser_version",
      ];
      await client.query("UPDATE product_variants SET active = false WHERE product_id = ANY($1) AND NOT id = ANY($2)", [
        ids,
        variants.map((v) => v.id),
      ]);
      await client.query(
        `INSERT INTO product_variants (id, product_id, external_id, position, title, sku, price_cents, compare_at_cents, currency, in_stock,
           width_cm, depth_cm, height_cm, height_nominal, dimensions_source, from_page, parser_version)
         SELECT v.id, v."productId", v."externalId", v.position, v.title, v.sku, v."priceCents", v."compareAtCents", v.currency, v."inStock",
           v."widthCm", v."depthCm", v."heightCm", v."heightNominal", v."dimensionsSource", v."fromPage", $2
         FROM jsonb_to_recordset($1::jsonb) AS v(id text, "productId" text, "externalId" text, position int, title text, sku text, "priceCents" bigint, "compareAtCents" bigint,
           currency text, "inStock" boolean, "widthCm" float8, "depthCm" float8, "heightCm" float8, "heightNominal" boolean, "dimensionsSource" text, "fromPage" boolean)
         ON CONFLICT (id) DO UPDATE SET position = excluded.position, title = excluded.title, sku = excluded.sku, price_cents = excluded.price_cents,
           compare_at_cents = excluded.compare_at_cents, currency = excluded.currency, in_stock = excluded.in_stock, active = true,
           ${sizeColumns.map((c) => `${c} = CASE WHEN ${keep} THEN product_variants.${c} ELSE excluded.${c} END`).join(", ")}`,
        [JSON.stringify(variants), PARSER_VERSION],
      );
      for (const r of unique) {
        if (r.images.length > 0) await saveImages(client, r.id, r.images);
      }
      await applyGate(client, ids);
    });
  }

  /** Marks products as still on sale without changing anything else about them. */
  async markListed(lease: Lease, externalIds: string[]) {
    if (externalIds.length === 0) {
      return;
    }
    await this.leased(lease, async (client) =>
      client.query(
        "UPDATE products SET last_seen_run = $3, last_seen_at = now() WHERE source_id = $1 AND external_id = ANY($2)",
        [lease.sourceId, externalIds, lease.runId],
      ),
    );
  }

  /**
   * After a complete reading, archives what it didn't mention. A sudden, large drop is only believed once several
   * complete readings in a row agree on it. Returns null when it isn't believed yet.
   */
  async archiveUnseen(
    lease: Lease,
    { minimum, share }: { minimum: number; share: number },
  ): Promise<{ archived: number } | { held: number; of: number }> {
    return this.leased(lease, async (client) => {
      const { rows } = await client.query<{ listed: number; gone: number }>(
        `SELECT count(*)::int AS listed, (count(*) FILTER (WHERE last_seen_run <> $2))::int AS gone FROM products WHERE source_id = $1 AND state <> 'archived'`,
        [lease.sourceId, lease.runId],
      );
      const { listed, gone } = rows[0]!;
      const suspicious = gone > 0 && (gone === listed || (listed >= minimum && gone > listed * share));
      const streak = await client.query<{ shrink_streak: number }>(
        "UPDATE sources SET shrink_streak = CASE WHEN $2 THEN shrink_streak + 1 ELSE 0 END WHERE id = $1 RETURNING shrink_streak",
        [lease.sourceId, suspicious],
      );
      if (suspicious && streak.rows[0]!.shrink_streak < SHRINK_CONFIRMATIONS) {
        return { held: gone, of: listed };
      }
      if (suspicious) {
        await client.query("UPDATE sources SET shrink_streak = 0 WHERE id = $1", [lease.sourceId]);
      }
      const { rowCount } = await client.query(
        "UPDATE products SET state = 'archived', staging_reasons = '{delisted}', updated_at = now() WHERE source_id = $1 AND state <> 'archived' AND last_seen_run <> $2",
        [lease.sourceId, lease.runId],
      );
      return { archived: rowCount ?? 0 };
    });
  }

  // ---- Product pages ----

  /**
   * Products with an option that isn't fully sized, or that was sized by an older reader, least recently opened first.
   * Pages that were opened lately with today's reader have nothing new to say.
   */
  async productsNeedingDetail(sourceId: string, retryDays: number, limit: number): Promise<ProductForSizing[]> {
    const { rows } = await this.pool.query<ProductForSizing>(
      `SELECT p.id, p.url, p.title, p.description, p.category,
         (SELECT jsonb_agg(jsonb_build_object('id', v.id, 'externalId', v.external_id, 'sku', v.sku, 'title', v.title) ORDER BY v.position)
          FROM product_variants v WHERE v.product_id = p.id AND v.active) AS variants
       FROM products p
       WHERE p.source_id = $1 AND p.state <> 'archived' AND p.category IS NOT NULL
         AND EXISTS (SELECT 1 FROM product_variants v WHERE v.product_id = p.id AND v.active AND (NOT v.placeable OR v.height_nominal OR v.parser_version < $2))
         AND (p.detail_checked_at IS NULL OR p.detail_parser_version < $2 OR p.detail_checked_at < now() - $3 * interval '1 day')
       ORDER BY p.detail_checked_at NULLS FIRST, p.first_seen_at DESC LIMIT $4`,
      [sourceId, PARSER_VERSION, retryDays, limit],
    );
    return rows;
  }

  /** Replaces the sizes of a product's options with what its page says now, including where it says nothing. */
  async saveDetail(
    lease: Lease,
    productId: string,
    detail: { sizes: VariantSize[]; description: string | null; images: string[] } | null,
  ) {
    await this.leased(lease, async (client) => {
      await client.query(
        "UPDATE products SET detail_checked_at = now(), detail_parser_version = $2, description = coalesce(description, $3) WHERE id = $1",
        [productId, PARSER_VERSION, detail?.description ?? null],
      );
      if (!detail) {
        return;
      }
      for (const { id, dimensions, source, heightNominal } of detail.sizes) {
        await client.query(
          `UPDATE product_variants SET width_cm = $2, depth_cm = $3, height_cm = $4, dimensions_source = $5, height_nominal = $6, from_page = $5::text IS NOT NULL, parser_version = $7 WHERE id = $1`,
          [id, dimensions.widthCm, dimensions.depthCm, dimensions.heightCm, source, heightNominal, PARSER_VERSION],
        );
      }
      const { rowCount } = await client.query("SELECT 1 FROM product_images WHERE product_id = $1 LIMIT 1", [
        productId,
      ]);
      if (rowCount === 0) {
        await saveImages(client, productId, detail.images);
      }
      await applyGate(client, [productId]);
    });
  }
}

/** Lines up new pictures for mirroring and retires the ones the store no longer shows. Our copies are kept. */
async function saveImages(client: Client, productId: string, urls: string[]) {
  await client.query("UPDATE product_images SET active = false WHERE product_id = $1 AND NOT source_url = ANY($2)", [
    productId,
    urls,
  ]);
  await client.query(
    `INSERT INTO product_images (product_id, source_url, position) SELECT $1, url, n FROM unnest($2::text[]) WITH ORDINALITY AS u(url, n)
     ON CONFLICT (product_id, source_url) DO UPDATE SET position = excluded.position, active = true`,
    [productId, urls],
  );
}
