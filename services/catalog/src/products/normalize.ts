import type { DefaultUnit } from "../dimensions/measure.ts";
import { itemAt } from "../item-at.ts";
import { classify } from "../taxonomy/classify.ts";
import { searchTermsFor, shapeOf } from "../taxonomy/describe.ts";
import type { Category, ProductRecord, RawProduct, RawVariant, VariantRecord } from "../types.ts";
import { withNominalHeight } from "./nominal-height.ts";
import { cleanPictures } from "./pictures.ts";
import { toCents } from "./price.ts";
import { sizeOptions } from "./size-options.ts";
import type { OptionSized } from "./size-options.ts";
import { orNull, tidy, toDescription, toPlainText } from "./text.ts";

export type SourceDefaults = { id: string; currency: string; defaultUnit: DefaultUnit };

export type Normalized = { product: ProductRecord } | { skipped: "not-furniture" | "no-title" | "bad-url" };

type Setting = { source: SourceDefaults; category: Category | null; rugHeightCm: number | null };

export function normalizeProduct(
  raw: RawProduct,
  source: SourceDefaults,
  rugHeightCm: number | null = null,
): Normalized {
  const title = tidy(raw.title);
  if (title.length === 0) {
    return { skipped: "no-title" };
  }
  if (!/^https?:\/\//iu.test(raw.url)) {
    return { skipped: "bad-url" };
  }
  const category = classify({ title, productType: raw.productType, breadcrumbs: raw.breadcrumbs });
  return category === "not-furniture"
    ? { skipped: "not-furniture" }
    : { product: toRecord({ ...raw, title }, { source, category, rugHeightCm }) };
}

function toRecord(raw: RawProduct, setting: Setting): ProductRecord {
  const { source, category } = setting;
  const text = toPlainText(raw.description ?? "");
  return {
    id: `${source.id}:${raw.externalId}`,
    source: source.id,
    externalId: raw.externalId,
    url: raw.url,
    title: raw.title,
    brand: orNull(tidy(raw.brand)),
    description: toDescription(text),
    category: category?.slug ?? null,
    searchTerms: category ? searchTermsFor(category) : "",
    fromPage: raw.fromPage ?? false,
    images: cleanPictures(raw.images),
    variants: toVariants(raw, text, setting),
  };
}

function toVariants(raw: RawProduct, text: string, { source, category, rugHeightCm }: Setting): VariantRecord[] {
  const slug = category?.slug ?? null;
  const ids = idsFor(raw.variants);
  const sizes = sizeOptions(
    raw.variants.map(({ title, dimensions }) => ({ title, stated: dimensions })),
    {
      text: [raw.title, text, raw.sizeText ?? ""].join("\n"),
      textSource: raw.fromPage === true ? "page" : "description",
      productSize: raw.dimensions,
      unit: source.defaultUnit,
      shape: shapeOf(slug),
    },
  );
  return raw.variants.map((variant, index) => {
    const externalId = itemAt(ids, index);
    const { dimensions, source: dimensionsSource }: OptionSized = itemAt(sizes, index);
    return {
      id: `${source.id}:${raw.externalId}:${externalId}`,
      externalId,
      ...describeOption(variant),
      ...priceOf(variant, source.currency),
      ...withNominalHeight(dimensions, slug, rugHeightCm),
      dimensionsSource,
    };
  });
}

function describeOption({ title, sku, available }: RawVariant): Pick<VariantRecord, "title" | "sku" | "inStock"> {
  const name = title?.trim() ?? "";
  return {
    title: name.length === 0 || /^default title$/iu.test(name) ? null : tidy(name),
    sku: orNull(sku?.trim()),
    inStock: available !== false,
  };
}

function priceOf(
  { price, compareAtPrice, currency }: RawVariant,
  usualCurrency: string,
): Pick<VariantRecord, "priceCents" | "compareAtCents" | "currency"> {
  const priceCents = toCents(price);
  const before = toCents(compareAtPrice);
  const code = currency?.trim().toUpperCase() ?? "";
  return {
    priceCents,
    compareAtCents: before !== null && priceCents !== null && before > priceCents ? before : null,
    currency: /^[A-Z]{3}$/u.test(code) ? code : usualCurrency,
  };
}

function idsFor(variants: readonly RawVariant[]): string[] {
  const used = new Map<string, number>();
  return variants.map((variant) => {
    const id = usualId(variant);
    const times = (used.get(id) ?? 0) + 1;
    used.set(id, times);
    return times === 1 ? id : `${id}~${times}`;
  });
}

function usualId({ externalId, sku, title }: RawVariant): string {
  const fromTitle = tidy(title)
    .toLowerCase()
    .replaceAll(/[^a-z0-9]+/gu, "-");
  return orNull(externalId?.trim()) ?? orNull(sku?.trim()) ?? orNull(fromTitle) ?? "default";
}
