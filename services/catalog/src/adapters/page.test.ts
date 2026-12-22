import { expect, it } from "vitest";

import { jsonLd, productPage } from "../../test/support/make.ts";
import { readProductPage } from "./page.ts";

function sizeTextIn(body: string): string {
  return readProductPage(`<html><body class="cart-drawer-ready"><main>${body}</main></body></html>`).sizeText;
}

it("reads a product, its offers and its category trail", () => {
  expect(readProductPage(productPage({ breadcrumbs: ["Home", "Living Room", "Sofas"] }))).toMatchObject({
    isProduct: true,
    title: "Thatcher Sofa",
    brand: "Shop",
    images: ["https://cdn.test/a.jpg"],
    breadcrumbs: ["Home", "Living Room", "Sofas"],
    variants: [{ price: "1000.00", available: true, sku: "sku-1" }],
  });
});

it("reads the options of a product group", () => {
  const short = {
    "@type": "Product",
    name: 'Thatcher - Sofa 72"',
    image: "https://cdn.test/72.jpg",
    offers: { "@type": "Offer", price: "3935.00", availability: "http://schema.org/InStock" },
  };
  const long = {
    "@type": "Product",
    name: 'Thatcher - Sofa 88"',
    offers: { "@type": "Offer", price: "4195.00", availability: "http://schema.org/OutOfStock" },
  };
  const group = { "@type": "ProductGroup", name: "Thatcher Sofa", category: "Sofas", hasVariant: [short, long] };
  const page = readProductPage(jsonLd(group));
  const unstated = { externalId: null, sku: null, currency: null, dimensions: null };
  expect(page.variants).toEqual([
    { ...unstated, title: 'Thatcher - Sofa 72"', price: "3935.00", available: true },
    { ...unstated, title: 'Thatcher - Sofa 88"', price: "4195.00", available: false },
  ]);
  expect(page.images).toEqual(["https://cdn.test/72.jpg"]);
  expect(page.breadcrumbs).toEqual(["Sofas"]);
});

it("finds products inside a @graph and takes the low end of a price range", () => {
  const offers = { "@type": "AggregateOffer", lowPrice: 100, highPrice: 300 };
  const graph = [{ "@type": "WebSite" }, { "@type": ["Product"], name: "X", offers }];
  const { variants } = readProductPage(jsonLd({ "@context": "https://schema.org", "@graph": graph }));
  expect(variants.map(({ price }) => price)).toEqual([100]);
});

it("reads sizes written as schema.org quantities or named properties", () => {
  const html = jsonLd({
    "@type": "Product",
    name: "X",
    width: { "@type": "QuantitativeValue", value: 84, unitCode: "INH" },
    depth: "36 in",
    additionalProperty: [{ "@type": "PropertyValue", name: "Height", value: "32 in" }],
  });
  expect(readProductPage(html).dimensions).toEqual({ widthCm: 213.4, depthCm: 91.4, heightCm: 81.3 });
});

it("keeps each option's own size, currency and Shopify id", () => {
  const options = [180, 220].map((width, index) => {
    const url = `https://shop.test/products/s?variant=${index + 1}`;
    const offers = { "@type": "Offer", price: 1, priceCurrency: "CAD", url };
    return { "@type": "Product", name: `S${width}`, width: { value: width, unitCode: "CMT" }, offers };
  });
  const { variants } = readProductPage(jsonLd({ "@type": "ProductGroup", name: "S", hasVariant: options }));
  expect(variants).toMatchObject([
    { externalId: "1", currency: "CAD", dimensions: { widthCm: 180 } },
    { externalId: "2", currency: "CAD", dimensions: { widthCm: 220 } },
  ]);
});

it("leaves the address of a breadcrumb out of the trail", () => {
  const steps = [{ item: "https://shop.test/sofas" }, { item: { name: "Sofas" } }, { name: "Aria" }];
  const page = readProductPage(jsonLd({ "@type": "BreadcrumbList", itemListElement: steps }));
  expect(page.breadcrumbs).toEqual(["Sofas"]);
});

it("says when a page isn't a product, and survives broken markup", () => {
  expect(readProductPage("<html><body>About us</body></html>").isProduct).toBe(false);
  expect(readProductPage('<script type="application/ld+json">{ not json</script>').isProduct).toBe(false);
});

it("reads the sizes under a dimensions heading or in a description, and nothing else", () => {
  const text = sizeTextIn(`
    <div class="product-description" style="width: 100%; height: 100%">Overall: 84"W x 36"D x 32"H</div>
    <div class="[&>img]:w-full" data-x="a > b"><h3>Dimensions</h3><ul><li>Depth: 36"</li></ul></div>
    <section class="related-products"><div class="product-description">62"W x 38"D x 34"H</div></section>
    <div class="faq"><h3>Dimensions</h3><p>The King is 89" wide</p></div>
    <p>You need a room 120" x 144"</p><style>.a{width:100px}</style>`);
  expect(text).toContain('84"W x 36"D x 32"H');
  expect(text).toContain('Depth: 36"');
  expect(text).not.toMatch(/62|89|120|100/u);
});
