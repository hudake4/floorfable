import type { ListedProduct, Product, ProductVariant } from "../contract.ts";
import type { FoundProduct, StoredProduct } from "../read/types.ts";
import { categoryBySlug } from "../taxonomy/describe.ts";
import type { PublishedVariant } from "../types.ts";

export function presentProduct(stored: StoredProduct, imageBaseUrl: string): Product {
  const { url, title, brand, description, category, images, variants } = stored.published;
  return {
    id: stored.id,
    source: stored.source,
    status: stored.listed ? "available" : "delisted",
    url,
    title,
    brand,
    description,
    category: presentCategory(category),
    images: images.map(({ key, thumbnailKey, widthPx, heightPx }) => ({
      url: `${imageBaseUrl}/${key}`,
      thumbnailUrl: `${imageBaseUrl}/${thumbnailKey}`,
      widthPx,
      heightPx,
    })),
    variants: variants.map((variant) => presentVariant(variant, stored.listed)),
    firstSeenAt: stored.firstSeenAt.toISOString(),
    updatedAt: stored.updatedAt.toISOString(),
  };
}

export function presentFound(found: FoundProduct, imageBaseUrl: string): ListedProduct {
  const product = presentProduct(found, imageBaseUrl);
  const { matchingVariantIds } = found;
  return {
    ...product,
    variants: product.variants.filter(({ discontinued }) => !discontinued),
    price: priceRange(product.variants.filter(({ id }) => matchingVariantIds.includes(id))),
    matchingVariantIds,
  };
}

function presentCategory(slug: string): Product["category"] {
  const category = categoryBySlug(slug);
  return category
    ? { slug, label: category.label, group: category.group, rooms: [...category.rooms] }
    : { slug, label: slug, group: "other", rooms: ["other"] };
}

function presentVariant(variant: PublishedVariant, isListed: boolean): ProductVariant {
  const { id, title, sku, currency, widthCm, depthCm, heightCm } = variant;
  const isOffered = isListed && variant.active;
  return {
    id,
    title,
    sku,
    price: toMajorUnits(variant.priceCents),
    compareAtPrice: toMajorUnits(variant.compareAtCents),
    currency,
    inStock: isOffered && variant.inStock,
    discontinued: !isOffered,
    dimensions: { widthCm, depthCm, heightCm, heightIsNominal: variant.heightNominal },
    sceneSize: { x: toMetres(widthCm), y: toMetres(heightCm), z: toMetres(depthCm) },
  };
}

function priceRange(variants: readonly ProductVariant[]): ListedProduct["price"] {
  const priced = variants.flatMap(({ price, currency }) => (price === null ? [] : [{ price, currency }]));
  const currency = priced[0]?.currency;
  if (currency === undefined) {
    return null;
  }
  const prices = priced.filter((variant) => variant.currency === currency).map(({ price }) => price);
  return { min: Math.min(...prices), max: Math.max(...prices), currency };
}

function toMajorUnits(cents: number | null): number | null {
  return cents === null ? null : cents / 100;
}

function toMetres(cm: number): number {
  return Math.round(cm * 100) / 10_000;
}
