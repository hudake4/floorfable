import { expect, it } from "vitest";

import { itemAt } from "../item-at.ts";
import type { ProductRecord, RawProduct, VariantRecord } from "../types.ts";
import { normalizeProduct } from "./normalize.ts";
import type { SourceDefaults } from "./normalize.ts";
import { toCents } from "./price.ts";

const defaults: SourceDefaults = { id: "shop", currency: "USD", defaultUnit: "in" };

function raw(overrides: Partial<RawProduct> = {}): RawProduct {
  return {
    externalId: "42",
    url: "https://shop.test/products/thatcher-sofa",
    title: "Thatcher Sofa",
    brand: "Shop",
    description: "<p>A deep sofa.</p>",
    productType: "Sofa",
    images: ["https://cdn.test/a.jpg"],
    variants: [{ title: "Default Title", sku: "s1", price: "1000.00", available: true }],
    ...overrides,
  };
}

function product(overrides: Partial<RawProduct> = {}): ProductRecord {
  const result = normalizeProduct(raw(overrides), defaults);
  if (!("product" in result)) {
    throw new Error(`Skipped: ${result.skipped}`);
  }
  return result.product;
}

function sized(description: string, defaultUnit: "in" | "cm" = "in"): VariantRecord {
  const result = normalizeProduct(raw({ description }), { ...defaults, defaultUnit });
  return itemAt("product" in result ? result.product.variants : [], 0);
}

function heightOf(item: RawProduct, stand: number | null): [number | null, boolean] {
  const result = normalizeProduct(item, defaults, stand);
  const { dimensions, heightNominal } = itemAt("product" in result ? result.product.variants : [], 0);
  return [dimensions.heightCm, heightNominal];
}

it("reads prices the way stores print them", () => {
  expect(toCents("3935.00")).toBe(393_500);
  expect(toCents(19.99)).toBe(1999);
  expect(toCents("$1,299.50")).toBe(129_950);
  expect(toCents("1.299,00 €")).toBe(129_900);
  expect(toCents("1.299 €")).toBe(129_900);
  expect(toCents("1 299,50 kr")).toBe(129_950);
  expect(toCents("1,299,000")).toBe(129_900_000);
  expect(toCents("49,9")).toBe(4990);
});

it("takes the low end of a range", () => {
  expect(toCents("$1,200 - $1,500")).toBe(120_000);
  expect(toCents("$99.50–$120")).toBe(9950);
});

it("treats zero, missing and unreadable prices as no price", () => {
  expect(toCents("0.00")).toBeNull();
  expect(toCents(0)).toBeNull();
  expect(toCents(null)).toBeNull();
  expect(toCents("")).toBeNull();
  expect(toCents("call us")).toBeNull();
});

it("makes a record with a category, options and ids that name the store", () => {
  const found = product();
  expect(found).toMatchObject({
    id: "shop:42",
    source: "shop",
    title: "Thatcher Sofa",
    category: "sofa",
    description: "A deep sofa.",
  });
  expect(found.searchTerms).toContain("couch");
  expect(found.variants).toMatchObject([
    {
      id: "shop:42:s1",
      title: null,
      sku: "s1",
      priceCents: 100_000,
      compareAtCents: null,
      currency: "USD",
      inStock: true,
    },
  ]);
});

it("keeps price and stock with the option they belong to", () => {
  const found = product({
    variants: [
      { title: 'Sofa 88"', price: "4195.00", compareAtPrice: "4695.00", available: true },
      { title: 'Sofa 72"', price: "3935.00", compareAtPrice: "3935.00", available: false },
    ],
  });
  expect(
    found.variants.map(({ priceCents, compareAtCents, inStock }) => [priceCents, compareAtCents, inStock]),
  ).toEqual([
    [419_500, 469_500, true],
    [393_500, null, false],
  ]);
});

it("gives every option its own id, even when the store repeats one", () => {
  const found = product({
    variants: [
      { title: "a", sku: "x" },
      { title: "b", sku: "x" },
      { title: "c", externalId: "9", sku: "x" },
      { title: null },
    ],
  });
  expect(found.variants.map(({ externalId }) => externalId)).toEqual(["x", "x~2", "9", "default"]);
});

it("believes the currency on the page over the store's usual one", () => {
  const found = product({
    variants: [
      { title: "a", price: "1.299,00 €", currency: "eur" },
      { title: "b", price: 5, currency: "euros" },
    ],
  });
  expect(found.variants.map(({ priceCents, currency }) => [priceCents, currency])).toEqual([
    [129_900, "EUR"],
    [500, "USD"],
  ]);
});

it("keeps a possible find without a category, so that it shows up in the coverage", () => {
  expect(product({ title: "The Aria", productType: "" }).category).toBeNull();
});

it("leaves out what isn't furniture and says why", () => {
  expect(normalizeProduct(raw({ title: "Hudsonia Carbon", productType: "Fabric Sample" }), defaults)).toEqual({
    skipped: "not-furniture",
  });
  expect(normalizeProduct(raw({ title: "  " }), defaults)).toEqual({ skipped: "no-title" });
  expect(normalizeProduct(raw({ url: ["javascript", "alert(1)"].join(":") }), defaults)).toEqual({
    skipped: "bad-url",
  });
});

it("reads sizes from the description, in the store's usual unit when none is given", () => {
  expect(sized("<ul><li>Overall: 84&quot;W x 36&quot;D x 32&quot;H</li></ul>")).toMatchObject({
    dimensions: { widthCm: 213.4, depthCm: 91.4, heightCm: 81.3 },
    dimensionsSource: "description",
  });
  expect(sized("Width: 200 Depth: 90", "cm")).toMatchObject({
    dimensions: { widthCm: 200, depthCm: 90, heightCm: null },
  });
  expect(sized("<p>So comfy.</p>")).toMatchObject({
    dimensions: { widthCm: null, depthCm: null, heightCm: null },
    dimensionsSource: null,
  });
});

it("only stands in a height for rugs, only when told to, and says so", () => {
  const rug = raw({ title: "Wool Rug", productType: "Rug", variants: [{ title: "8' x 10'" }] });
  expect(heightOf(rug, null)).toEqual([null, false]);
  expect(heightOf(rug, 1)).toEqual([1, true]);
  expect(heightOf({ ...rug, description: "8' x 10' x 0.5\"" }, 1)).toEqual([1.3, false]);
  expect(heightOf(raw({ description: '84"W x 36"D' }), 1)).toEqual([null, false]);
});

it("cleans pictures: no repeats at other sizes, no odd addresses, a sensible number", () => {
  const found = product({
    images: [
      "//cdn.test/a.jpg?v=1&width=500",
      "https://cdn.test/a.jpg?v=1&width=1500",
      "data:image/png;base64,AAAA",
      "https://cdn.test/b.jpg",
      ...Array.from({ length: 30 }, (_, index) => `https://cdn.test/x${index}.jpg`),
    ],
  });
  expect(found.images.slice(0, 2)).toEqual(["https://cdn.test/a.jpg?v=1&width=500", "https://cdn.test/b.jpg"]);
  expect(found.images).toHaveLength(8);
});

it("limits long descriptions and turns markup and entities into text", () => {
  const found = product({ description: `<p>Tom &amp; Jerry&rsquo;s</p><p>${"word ".repeat(1000)}</p>` });
  expect(found.description).toMatch(/^Tom & Jerry’s word/u);
  expect(found.description?.length).toBeLessThanOrEqual(2000);
});
