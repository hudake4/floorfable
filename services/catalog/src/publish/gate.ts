import type { Client } from "../database.ts";
import { inTurn } from "../in-turn.ts";
import type { PublishedImage, PublishedProduct, PublishedVariant } from "../types.ts";
import { placeable } from "./placeable.ts";
import type { ImageRow, ProductRow, VariantRow } from "./rows.ts";
import { stagingReasons } from "./staging-reasons.ts";
import type { StagingReason } from "./staging-reasons.ts";

export async function applyGate(client: Client, productIds: readonly string[]): Promise<void> {
  const products = await client.query<ProductRow>(
    `SELECT id, url, title, brand, description, category, published FROM products WHERE id = ANY($1) AND state <> 'archived' ORDER BY id FOR UPDATE`,
    [productIds],
  );
  const variants = await client.query<VariantRow>(
    "SELECT * FROM product_variants WHERE product_id = ANY($1) AND active ORDER BY position",
    [productIds],
  );
  const images = await client.query<ImageRow>(
    "SELECT * FROM product_images WHERE product_id = ANY($1) AND status = 'stored' ORDER BY active DESC, position",
    [productIds],
  );
  const variantsOf = Map.groupBy(variants.rows, (variant) => variant.product_id);
  const imagesOf = Map.groupBy(images.rows, (image) => image.product_id);
  await inTurn(products.rows, async (product) =>
    judge(client, product, variantsOf.get(product.id) ?? [], newestPictures(imagesOf.get(product.id) ?? [])),
  );
}

async function judge(
  client: Client,
  product: ProductRow,
  options: readonly VariantRow[],
  pictures: readonly ImageRow[],
): Promise<void> {
  const reasons = stagingReasons(product, options, pictures.length);
  await (reasons.length > 0
    ? stage(client, product.id, reasons)
    : publish(client, product.id, {
        url: product.url,
        title: product.title,
        brand: product.brand,
        description: product.description ?? "",
        category: product.category ?? "",
        images: pictures.map((picture) => toPublishedImage(picture)),
        variants: withRetired(options, product.published),
      }));
}

async function stage(client: Client, id: string, reasons: readonly StagingReason[]): Promise<void> {
  await client.query("UPDATE products SET state = 'staged', staging_reasons = $2 WHERE id = $1", [id, reasons]);
}

async function publish(client: Client, id: string, product: PublishedProduct): Promise<void> {
  await client.query(
    `UPDATE products SET state = 'published', staging_reasons = '{}',
       updated_at = CASE WHEN published IS DISTINCT FROM $2::jsonb OR state <> 'published' THEN now() ELSE updated_at END,
       published_at = coalesce(published_at, now()), published = $2::jsonb
     WHERE id = $1`,
    [id, JSON.stringify(product)],
  );
}

function newestPictures(stored: readonly ImageRow[]): readonly ImageRow[] {
  const current = stored.filter(({ active }) => active);
  return current.length > 0 ? current : stored;
}

function withRetired(options: readonly VariantRow[], before: PublishedProduct | null): PublishedVariant[] {
  const live = options.map((option) => placeable(option)).filter((variant) => variant !== null);
  const liveIds = new Set(live.map(({ id }) => id));
  const retired = (before?.variants ?? [])
    .filter(({ id }) => !liveIds.has(id))
    .map((variant) => ({ ...variant, active: false, inStock: false }));
  return [...live, ...retired];
}

function toPublishedImage(row: ImageRow): PublishedImage {
  return { key: row.storage_key, thumbnailKey: row.thumbnail_key, widthPx: row.width_px, heightPx: row.height_px };
}
