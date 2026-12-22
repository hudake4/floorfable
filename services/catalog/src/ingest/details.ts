import type { Client, Pool } from "../database.ts";
import { PARSER_VERSION } from "../dimensions/parse.ts";
import { inTurn } from "../in-turn.ts";
import { applyGate } from "../publish/gate.ts";
import { whileLeased } from "./leases.ts";
import { saveImages } from "./save-images.ts";
import type { Detail, Lease, ProductForSizing, VariantSize } from "./types.ts";

export async function productsNeedingDetail(
  pool: Pool,
  sourceId: string,
  { retryDays, limit }: { retryDays: number; limit: number },
): Promise<ProductForSizing[]> {
  const { rows } = await pool.query<ProductForSizing>(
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

export async function saveDetail(pool: Pool, lease: Lease, productId: string, detail: Detail | null): Promise<void> {
  await whileLeased(pool, lease, async (client) => {
    await client.query(
      "UPDATE products SET detail_checked_at = now(), detail_parser_version = $2, description = coalesce(description, $3) WHERE id = $1",
      [productId, PARSER_VERSION, detail?.description ?? null],
    );
    if (detail) {
      await inTurn(detail.sizes, async (size) => saveSize(client, size));
      await saveFirstImages(client, productId, detail.images);
      await applyGate(client, [productId]);
    }
  });
}

async function saveSize(client: Client, { id, dimensions, source, heightNominal }: VariantSize): Promise<void> {
  await client.query(
    `UPDATE product_variants SET width_cm = $2, depth_cm = $3, height_cm = $4, dimensions_source = $5, height_nominal = $6, from_page = $5::text IS NOT NULL, parser_version = $7 WHERE id = $1`,
    [id, dimensions.widthCm, dimensions.depthCm, dimensions.heightCm, source, heightNominal, PARSER_VERSION],
  );
}

async function saveFirstImages(client: Client, productId: string, images: readonly string[]): Promise<void> {
  const { rowCount } = await client.query("SELECT 1 FROM product_images WHERE product_id = $1 LIMIT 1", [productId]);
  if (rowCount === 0) {
    await saveImages(client, productId, images);
  }
}
