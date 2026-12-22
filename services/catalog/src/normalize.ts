import type { DefaultUnit } from "./dimensions.ts";
import { decodeEntities, htmlToText } from "./html.ts";
import { classify, searchTermsFor, shapeOf } from "./taxonomy.ts";
import type { ProductRecord, RawProduct, RawVariant, VariantRecord } from "./types.ts";
import { sizeOptions } from "./variant-size.ts";
import type { OptionSized } from "./variant-size.ts";

export type SourceDefaults = {
  id: string;
  currency: string;
  defaultUnit: DefaultUnit;
};

export type Normalized = { product: ProductRecord } | { skipped: "not-furniture" | "no-title" | "bad-url" };

const MAX_DESCRIPTION = 2000;
const MAX_IMAGES = 8;

/**
 * A printed price to cents, in either style: "$1,299.50" or "1.299,50 €". A range such as "$1,200 - $1,500" gives its
 * low end. Zero and nonsense mean "no price", not "free": stores print 0.00 for items you configure first.
 */
export function toCents(price: number | string | null | undefined): number | null {
  if (typeof price === "number") {
    return Number.isFinite(price) && price > 0 ? Math.round(price * 100) : null;
  }
  const digits = /\d(?:[\d.,'’]|[\s  ](?=\d{3}(?!\d)))*/
    .exec(price ?? "")?.[0]
    .replaceAll(/[\s  '’]/g, "")
    .replace(/[.,]+$/, "");
  if (!digits) {
    return null;
  }
  const last = Math.max(digits.lastIndexOf("."), digits.lastIndexOf(","));
  const bothKinds = digits.includes(".") && digits.includes(",");
  const repeated = last !== -1 && digits.split(digits[last]!).length > 2;
  // "1.299" and "1,299,000" group thousands. Otherwise the last separator is the decimal point.
  const isDecimal = last !== -1 && (bothKinds || (!repeated && digits.length - last - 1 !== 3));
  const plain = (text: string) => text.replaceAll(/[.,]/g, "");
  const value = Number(isDecimal ? `${plain(digits.slice(0, last))}.${digits.slice(last + 1)}` : plain(digits));
  return Number.isFinite(value) && value > 0 ? Math.round(value * 100) : null;
}

const tidy = (text: string | null | undefined) =>
  decodeEntities(text ?? "")
    .replaceAll(/\s+/g, " ")
    .trim();

function cleanImages(urls: string[]): string[] {
  // The same picture often comes at several sizes; the address up to "?" identifies it.
  const pictures = new Map<string, string>();
  for (const raw of urls) {
    const url = raw.trim().replace(/^\/\//, "https://");
    if (!/^https?:\/\//i.test(url) || !URL.canParse(url)) {
      continue;
    }
    const key = url.split("?")[0]!;
    if (!pictures.has(key)) {
      pictures.set(key, url);
    }
    if (pictures.size >= MAX_IMAGES) {
      break;
    }
  }
  return [...pictures.values()];
}

/** An id for each option that stays the same from one reading to the next, and that no two options share. */
function idsFor(variants: RawVariant[]): string[] {
  const used = new Map<string, number>();
  return variants.map((v) => {
    const base =
      v.externalId?.trim() ||
      v.sku?.trim() ||
      tidy(v.title)
        .toLowerCase()
        .replaceAll(/[^a-z0-9]+/g, "-") ||
      "default";
    const times = used.get(base) ?? 0;
    used.set(base, times + 1);
    return times === 0 ? base : `${base}~${times + 1}`;
  });
}

export function toPlainText(description: string | null | undefined): string {
  const text = description ?? "";
  return /<[a-z!/]/i.test(text) ? htmlToText(text) : decodeEntities(text).trim();
}

export const toDescription = (text: string) => text.replaceAll(/\s+/g, " ").trim().slice(0, MAX_DESCRIPTION) || null;

/**
 * Rugs lie flat and stores rarely say how thick they are. If we've been told to, stand in a height, marked as made up.
 * With no height to use, such rugs stay unpublished like anything else without a full size.
 */
export function withNominalHeight(
  { dimensions, source }: OptionSized,
  category: string | null,
  heightCm: number | null,
) {
  const nominal =
    category === "rug" && heightCm !== null && dimensions.heightCm === null && dimensions.widthCm !== null;
  return {
    dimensions: nominal ? { ...dimensions, heightCm } : dimensions,
    dimensionsSource: source,
    heightNominal: nominal,
  };
}

export function normalizeProduct(
  raw: RawProduct,
  source: SourceDefaults,
  rugHeightCm: number | null = null,
): Normalized {
  const title = tidy(raw.title);
  if (!title) {
    return { skipped: "no-title" };
  }
  if (!/^https?:\/\//i.test(raw.url)) {
    return { skipped: "bad-url" };
  }

  const category = classify({ title, productType: raw.productType, breadcrumbs: raw.breadcrumbs });
  if (category === "not-furniture") {
    return { skipped: "not-furniture" };
  }
  const slug = category?.slug ?? null;

  const id = `${source.id}:${raw.externalId}`;
  const text = toPlainText(raw.description);
  const ids = idsFor(raw.variants);
  const sizes = sizeOptions(
    raw.variants.map((v) => ({ title: v.title, stated: v.dimensions })),
    {
      text: [title, text, raw.sizeText ?? ""].join("\n"),
      textSource: raw.fromPage ? "page" : "description",
      productSize: raw.dimensions,
      unit: source.defaultUnit,
      shape: shapeOf(slug),
    },
  );

  const variants = raw.variants.map((v, i): VariantRecord => {
    const priceCents = toCents(v.price);
    const compareAt = toCents(v.compareAtPrice);
    const currency = v.currency?.trim().toUpperCase();
    return {
      id: `${id}:${ids[i]}`,
      externalId: ids[i]!,
      title: v.title && !/^default title$/i.test(v.title.trim()) ? tidy(v.title) : null,
      sku: v.sku?.trim() || null,
      priceCents,
      // Only a "was" price that is higher than today's is worth showing.
      compareAtCents: compareAt !== null && priceCents !== null && compareAt > priceCents ? compareAt : null,
      currency: currency && /^[A-Z]{3}$/.test(currency) ? currency : source.currency,
      inStock: v.available !== false,
      ...withNominalHeight(sizes[i]!, slug, rugHeightCm),
    };
  });

  return {
    product: {
      id,
      source: source.id,
      externalId: raw.externalId,
      url: raw.url,
      title,
      brand: tidy(raw.brand) || null,
      description: toDescription(text),
      category: slug,
      searchTerms: category ? searchTermsFor(category) : "",
      fromPage: raw.fromPage ?? false,
      images: cleanImages(raw.images),
      variants,
    },
  };
}
