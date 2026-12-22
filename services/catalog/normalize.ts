import { createHash } from "node:crypto";
import { parseDimensions, type DefaultUnit } from "./dimensions.ts";
import { decodeEntities, htmlToText } from "./html.ts";
import { classify } from "./taxonomy.ts";
import { hasAnyDimension, noDimensions, type Dimensions, type DimensionSource, type ProductRecord, type RawProduct, type RawVariant, type Variant } from "./types.ts";

export interface SourceDefaults {
  id: string;
  currency: string;
  defaultUnit: DefaultUnit;
}

export type Normalized = { product: ProductRecord } | { skipped: "not-furniture" | "no-title" | "bad-url" };

const MAX_DESCRIPTION = 2000;
const MAX_IMAGES = 12;

/** "3935.00" or 3935 to cents. Zero and nonsense mean "no price", not "free": stores print 0.00 for items you configure first. */
export function toCents(price: number | string | null | undefined): number | null {
  if (price === null || price === undefined || price === "") return null;
  const value = typeof price === "number" ? price : parseFloat(String(price).replace(/[^0-9.]/g, ""));
  return Number.isFinite(value) && value > 0 ? Math.round(value * 100) : null;
}

const tidy = (text: string | null | undefined) => decodeEntities(text ?? "").replace(/\s+/g, " ").trim();

function cleanImages(urls: string[]): string[] {
  // The same picture often comes at several sizes; the address up to "?" identifies it.
  const pictures = new Map<string, string>();
  for (const raw of urls) {
    const url = raw.trim().replace(/^\/\//, "https://");
    if (!/^https?:\/\//i.test(url)) continue;
    const key = url.split("?")[0]!;
    if (!pictures.has(key)) pictures.set(key, url);
    if (pictures.size >= MAX_IMAGES) break;
  }
  return [...pictures.values()];
}

function cleanVariants(raw: RawVariant[]): Variant[] {
  return raw.map((v) => ({
    title: v.title && !/^default title$/i.test(v.title.trim()) ? tidy(v.title) : null,
    sku: v.sku ? String(v.sku).trim() || null : null,
    priceCents: toCents(v.price),
    inStock: v.available !== false,
  }));
}

function pricing(raw: RawVariant[]) {
  const priced = raw.map((v) => ({ price: toCents(v.price), compareAt: toCents(v.compareAtPrice) })).filter((v): v is { price: number; compareAt: number | null } => v.price !== null);
  if (priced.length === 0) return { priceCents: null, priceMaxCents: null, compareAtCents: null };
  const cheapest = priced.reduce((best, v) => (v.price < best.price ? v : best));
  return {
    priceCents: cheapest.price,
    priceMaxCents: Math.max(...priced.map((v) => v.price)),
    // Only a "was" price that is higher than today's is worth showing.
    compareAtCents: cheapest.compareAt !== null && cheapest.compareAt > cheapest.price ? cheapest.compareAt : null,
  };
}

function readDimensions(raw: RawProduct, text: string, unit: DefaultUnit): { dimensions: Dimensions; from: DimensionSource | null } {
  const given: Dimensions = { ...noDimensions(), ...(raw.dimensions ?? {}) };
  if (hasAnyDimension(given)) return { dimensions: given, from: raw.dimensionsFrom ?? "structured" };
  const parsed = text ? parseDimensions(text, unit) : null;
  return parsed ? { dimensions: parsed, from: "description" } : { dimensions: noDimensions(), from: null };
}

export function normalizeProduct(raw: RawProduct, source: SourceDefaults): Normalized {
  const title = tidy(raw.title);
  if (!title) return { skipped: "no-title" };
  if (!/^https?:\/\//i.test(raw.url)) return { skipped: "bad-url" };

  const category = classify({ title, productType: raw.productType, breadcrumbs: raw.breadcrumbs });
  if (!category) return { skipped: "not-furniture" };

  const description = raw.description ?? "";
  const text = /<[a-z!/]/i.test(description) ? htmlToText(description) : decodeEntities(description).trim();
  const { dimensions, from } = readDimensions(raw, text, source.defaultUnit);
  const variants = cleanVariants(raw.variants);
  const prices = pricing(raw.variants);

  const product: Omit<ProductRecord, "contentHash"> = {
    id: `${source.id}:${raw.externalId}`,
    source: source.id,
    externalId: raw.externalId,
    url: raw.url,
    title,
    brand: tidy(raw.brand) || null,
    description: text ? text.replace(/\s+/g, " ").trim().slice(0, MAX_DESCRIPTION) || null : null,
    category: category.slug,
    ...prices,
    currency: source.currency,
    inStock: variants.length > 0 && variants.some((v) => v.inStock),
    dimensions,
    dimensionsSource: from,
    images: cleanImages(raw.images),
    variants,
  };
  return { product: { ...product, contentHash: hash(product) } };
}

/** Changes whenever anything a visitor could see changes, so the store can tell an update from a repeat. */
function hash(product: Omit<ProductRecord, "contentHash">): string {
  return createHash("sha1").update(JSON.stringify(product)).digest("hex");
}
