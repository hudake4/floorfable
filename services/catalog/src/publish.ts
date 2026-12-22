import type { Client } from "./database.ts";
import type { PublishedImage, PublishedProduct, PublishedVariant } from "./types.ts";

/**
 * The gate between what was scraped and what the app may place in a room. A product is published only with a stored
 * picture, a description, a category and at least one option whose width, depth and height are all known.
 */

export type StagingReason =
  | "missing-image"
  | "missing-description"
  | "missing-category"
  | "missing-options"
  | "missing-width"
  | "missing-depth"
  | "missing-height";

type ProductRow = {
  id: string;
  url: string;
  title: string;
  brand: string | null;
  description: string | null;
  category: string | null;
  state: "staged" | "published" | "archived";
  published: PublishedProduct | null;
};

type VariantRow = {
  id: string;
  product_id: string;
  title: string | null;
  sku: string | null;
  price_cents: string | null;
  compare_at_cents: string | null;
  currency: string;
  in_stock: boolean;
  width_cm: number | null;
  depth_cm: number | null;
  height_cm: number | null;
  height_nominal: boolean;
};

type ImageRow = {
  product_id: string;
  storage_key: string;
  thumbnail_key: string;
  width_px: number;
  height_px: number;
  active: boolean;
};

/** An option with a full size, or null. */
function placeable(v: VariantRow): PublishedVariant | null {
  if (v.width_cm === null || v.depth_cm === null || v.height_cm === null) {
    return null;
  }
  return {
    id: v.id,
    title: v.title,
    sku: v.sku,
    priceCents: v.price_cents === null ? null : Number(v.price_cents),
    compareAtCents: v.compare_at_cents === null ? null : Number(v.compare_at_cents),
    currency: v.currency,
    inStock: v.in_stock,
    widthCm: v.width_cm,
    depthCm: v.depth_cm,
    heightCm: v.height_cm,
    heightNominal: v.height_nominal,
    active: true,
  };
}

export function stagingReasons(
  product: Pick<ProductRow, "description" | "category">,
  variants: VariantRow[],
  images: number,
): StagingReason[] {
  const reasons: StagingReason[] = [];
  if (images === 0) {
    reasons.push("missing-image");
  }
  if (!product.description?.trim()) {
    reasons.push("missing-description");
  }
  if (!product.category) {
    reasons.push("missing-category");
  }
  if (variants.length === 0) {
    reasons.push("missing-options");
  } else if (!variants.some(placeable)) {
    // The option that comes closest says what is left to find.
    const gaps = (v: VariantRow) => [v.width_cm, v.depth_cm, v.height_cm].filter((size) => size === null).length;
    const closest = variants.reduce((best, v) => (gaps(v) < gaps(best) ? v : best));
    if (closest.width_cm === null) {
      reasons.push("missing-width");
    }
    if (closest.depth_cm === null) {
      reasons.push("missing-depth");
    }
    if (closest.height_cm === null) {
      reasons.push("missing-height");
    }
  }
  return reasons;
}

/**
 * Puts products through the gate again after anything about them changed. Has to run in the transaction that made the
 * change, with the products' rows locked, so that two workers can't publish different halves of an update.
 */
export async function applyGate(client: Client, productIds: string[]): Promise<{ published: number; staged: number }> {
  const counts = { published: 0, staged: 0 };
  if (productIds.length === 0) {
    return counts;
  }
  const products = await client.query<ProductRow>(
    `SELECT id, url, title, brand, description, category, state, published FROM products WHERE id = ANY($1) AND state <> 'archived' ORDER BY id FOR UPDATE`,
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
  const variantsOf = Map.groupBy(variants.rows, (v) => v.product_id);
  const imagesOf = Map.groupBy(images.rows, (i) => i.product_id);

  for (const product of products.rows) {
    const options = variantsOf.get(product.id) ?? [];
    const stored = imagesOf.get(product.id) ?? [];
    // Our copy of a picture stays good after the store replaces it, so use it until a newer one is in.
    const current = stored.filter((i) => i.active);
    const pictures = current.length > 0 ? current : stored;
    const reasons = stagingReasons(product, options, pictures.length);

    if (reasons.length > 0) {
      counts.staged++;
      await client.query("UPDATE products SET state = 'staged', staging_reasons = $2 WHERE id = $1", [
        product.id,
        reasons,
      ]);
      continue;
    }
    counts.published++;
    const live = options.map(placeable).filter((v) => v !== null);
    const liveIds = new Set(live.map((v) => v.id));
    const retired = (product.published?.variants ?? [])
      .filter((v) => !liveIds.has(v.id))
      .map((v) => ({ ...v, active: false, inStock: false }));
    const next: PublishedProduct = {
      url: product.url,
      title: product.title,
      brand: product.brand,
      description: product.description!,
      category: product.category!,
      images: pictures.map((i): PublishedImage => ({
        key: i.storage_key,
        thumbnailKey: i.thumbnail_key,
        widthPx: i.width_px,
        heightPx: i.height_px,
      })),
      variants: [...live, ...retired],
    };
    await client.query(
      `UPDATE products SET state = 'published', staging_reasons = '{}',
         updated_at = CASE WHEN published IS DISTINCT FROM $2::jsonb OR state <> 'published' THEN now() ELSE updated_at END,
         published_at = coalesce(published_at, now()), published = $2::jsonb
       WHERE id = $1`,
      [product.id, JSON.stringify(next)],
    );
  }
  return counts;
}
