import { describe, expect, it } from "vitest";
import { normalizeProduct, toCents } from "./normalize.ts";
import type { RawProduct } from "./types.ts";

const defaults = { id: "shop", currency: "USD", defaultUnit: "in" as const };

const raw = (overrides: Partial<RawProduct> = {}): RawProduct => ({
  externalId: "42",
  url: "https://shop.test/products/thatcher-sofa",
  title: "Thatcher Sofa",
  brand: "Shop",
  description: "<p>A deep sofa.</p>",
  productType: "Sofa",
  images: ["https://cdn.test/a.jpg"],
  variants: [{ title: "Default Title", sku: "s1", price: "1000.00", available: true }],
  ...overrides,
});

const product = (overrides: Partial<RawProduct> = {}) => {
  const result = normalizeProduct(raw(overrides), defaults);
  if (!("product" in result)) throw new Error(`Skipped: ${result.skipped}`);
  return result.product;
};

describe("toCents", () => {
  it("reads prices the way stores print them", () => {
    expect(toCents("3935.00")).toBe(393500);
    expect(toCents(19.99)).toBe(1999);
    expect(toCents("$1,299.50")).toBe(129950);
  });

  it("treats zero, missing and unreadable prices as no price", () => {
    expect(toCents("0.00")).toBeNull();
    expect(toCents(0)).toBeNull();
    expect(toCents(null)).toBeNull();
    expect(toCents("")).toBeNull();
    expect(toCents("call us")).toBeNull();
  });
});

describe("normalizeProduct", () => {
  it("makes a record with a category, a price and an id that names the store", () => {
    const p = product();
    expect(p).toMatchObject({
      id: "shop:42",
      source: "shop",
      title: "Thatcher Sofa",
      category: "sofa",
      priceCents: 100000,
      priceMaxCents: 100000,
      compareAtCents: null,
      currency: "USD",
      inStock: true,
      description: "A deep sofa.",
    });
    expect(p.variants).toEqual([{ title: null, sku: "s1", priceCents: 100000, inStock: true }]);
  });

  it("prices a product with several options from its cheapest, and keeps the top of the range", () => {
    const p = product({
      variants: [
        { title: 'Sofa 88"', price: "4195.00", compareAtPrice: "4695.00", available: true },
        { title: 'Sofa 72"', price: "3935.00", compareAtPrice: "4400.00", available: false },
        { title: 'Sofa 104"', price: "4995.00", available: true },
      ],
    });
    expect(p.priceCents).toBe(393500);
    expect(p.priceMaxCents).toBe(499500);
    // The "was" price that goes with the cheapest option.
    expect(p.compareAtCents).toBe(440000);
    expect(p.variants.map((v) => v.title)).toEqual(['Sofa 88"', 'Sofa 72"', 'Sofa 104"']);
  });

  it("ignores a 'was' price that isn't higher", () => {
    expect(product({ variants: [{ title: null, price: "100", compareAtPrice: "100" }] }).compareAtCents).toBeNull();
  });

  it("has no price rather than a free one when the store prints 0.00", () => {
    const p = product({ variants: [{ title: null, price: "0.00", available: true }] });
    expect(p.priceCents).toBeNull();
    expect(p.priceMaxCents).toBeNull();
    expect(p.inStock).toBe(true);
  });

  it("is in stock if any option is, and out of stock with no options at all", () => {
    expect(product({ variants: [{ title: "a", price: 1, available: false }, { title: "b", price: 1, available: true }] }).inStock).toBe(true);
    expect(product({ variants: [{ title: "a", price: 1, available: false }] }).inStock).toBe(false);
    expect(product({ variants: [] }).inStock).toBe(false);
  });

  it("leaves out what isn't furniture and says why", () => {
    expect(normalizeProduct(raw({ title: "Hudsonia Carbon", productType: "Fabric Sample" }), defaults)).toEqual({ skipped: "not-furniture" });
    expect(normalizeProduct(raw({ title: "  " }), defaults)).toEqual({ skipped: "no-title" });
    expect(normalizeProduct(raw({ url: "javascript:alert(1)" }), defaults)).toEqual({ skipped: "bad-url" });
  });

  it("reads sizes from the description", () => {
    const p = product({ description: "<ul><li>Overall: 84&quot;W x 36&quot;D x 32&quot;H</li></ul>" });
    expect(p.dimensions).toEqual({ widthCm: 213.4, depthCm: 91.4, heightCm: 81.3 });
    expect(p.dimensionsSource).toBe("description");
  });

  it("assumes the store's usual unit for a size without one", () => {
    const text = "Width: 200 Depth: 90";
    const result = normalizeProduct(raw({ description: text }), { ...defaults, defaultUnit: "cm" });
    expect("product" in result && result.product.dimensions).toMatchObject({ widthCm: 200, depthCm: 90 });
  });

  it("prefers sizes the adapter found, and remembers where they came from", () => {
    const p = product({ description: 'Width: 10"', dimensions: { widthCm: 200, depthCm: 90 }, dimensionsFrom: "page" });
    expect(p.dimensions).toEqual({ widthCm: 200, depthCm: 90, heightCm: null });
    expect(p.dimensionsSource).toBe("page");
  });

  it("has no size when none was given, and doesn't make one up", () => {
    const p = product({ description: "<p>So comfy.</p>" });
    expect(p.dimensions).toEqual({ widthCm: null, depthCm: null, heightCm: null });
    expect(p.dimensionsSource).toBeNull();
  });

  it("cleans pictures: no repeats at other sizes, no odd addresses, a sensible number", () => {
    const p = product({
      images: ["//cdn.test/a.jpg?v=1&width=500", "https://cdn.test/a.jpg?v=1&width=1500", "data:image/png;base64,AAAA", "https://cdn.test/b.jpg", ...Array.from({ length: 30 }, (_, i) => `https://cdn.test/x${i}.jpg`)],
    });
    expect(p.images.slice(0, 2)).toEqual(["https://cdn.test/a.jpg?v=1&width=500", "https://cdn.test/b.jpg"]);
    expect(p.images).toHaveLength(12);
  });

  it("limits long descriptions and turns markup and entities into text", () => {
    const p = product({ description: `<p>Tom &amp; Jerry&rsquo;s</p><p>${"word ".repeat(1000)}</p>` });
    expect(p.description!.startsWith("Tom & Jerry’s word")).toBe(true);
    expect(p.description!.length).toBeLessThanOrEqual(2000);
  });

  it("changes its fingerprint when something visible changes, and only then", () => {
    expect(product().contentHash).toBe(product().contentHash);
    expect(product({ variants: [{ title: null, price: "999.00", available: true }] }).contentHash).not.toBe(product().contentHash);
    expect(product({ title: "Thatcher Sofa II" }).contentHash).not.toBe(product().contentHash);
  });
});
