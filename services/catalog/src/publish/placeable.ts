import type { PublishedVariant } from "../types.ts";
import type { VariantRow } from "./rows.ts";

export function placeable(row: VariantRow): PublishedVariant | null {
  const { width_cm: widthCm, depth_cm: depthCm, height_cm: heightCm } = row;
  if (widthCm === null || depthCm === null || heightCm === null) {
    return null;
  }
  return {
    id: row.id,
    title: row.title,
    sku: row.sku,
    priceCents: toNumber(row.price_cents),
    compareAtCents: toNumber(row.compare_at_cents),
    currency: row.currency,
    inStock: row.in_stock,
    widthCm,
    depthCm,
    heightCm,
    heightNominal: row.height_nominal,
    active: true,
  };
}

function toNumber(bigint: string | null): number | null {
  return bigint === null ? null : Number(bigint);
}
