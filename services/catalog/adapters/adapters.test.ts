import { describe, expect, it } from "vitest";
import { RobotsError } from "../http.ts";
import { fakeHttp, httpFailure, productPage, recordingLog, shopifyProduct, source } from "../testing.ts";
import type { RawProduct } from "../types.ts";
import { readPageSize, readProductPage } from "./page.ts";
import { shopify } from "./shopify.ts";
import { sitemap } from "./sitemap.ts";

async function collect(generator: AsyncGenerator<RawProduct>): Promise<RawProduct[]> {
  const found: RawProduct[] = [];
  for await (const product of generator) found.push(product);
  return found;
}

const list = (products: unknown[]) => JSON.stringify({ products });

describe("shopify adapter", () => {
  it("reads every page of the product list", async () => {
    const first = Array.from({ length: 250 }, () => shopifyProduct());
    const second = [shopifyProduct(), shopifyProduct()];
    const http = fakeHttp({
      "https://shop.test/products.json?limit=250&page=1": list(first),
      "https://shop.test/products.json?limit=250&page=2": list(second),
    });
    const found = await collect(shopify({ source: source(), http, log: recordingLog() }));
    expect(found).toHaveLength(252);
    expect(http.requests).toHaveLength(2);
  });

  it("stops after a full last page by reading one more and finding it empty", async () => {
    const http = fakeHttp({
      "https://shop.test/products.json?limit=250&page=1": list(Array.from({ length: 250 }, () => shopifyProduct())),
      "https://shop.test/products.json?limit=250&page=2": list([]),
    });
    expect(await collect(shopify({ source: source(), http, log: recordingLog() }))).toHaveLength(250);
  });

  it("describes products the way the rest of the service expects", async () => {
    const http = fakeHttp({
      "https://shop.test/products.json?limit=250&page=1": list([
        shopifyProduct({
          id: 99,
          handle: "thatcher-sofa",
          images: [
            { src: "https://cdn.test/second.jpg", position: 2 },
            { src: "https://cdn.test/first.jpg", position: 1 },
          ],
          variants: [{ title: 'Sofa 72"', sku: "x", price: "3935.00", compare_at_price: "4400.00", available: true }],
        }),
      ]),
    });
    const [p] = await collect(shopify({ source: source(), http, log: recordingLog() }));
    expect(p).toMatchObject({
      externalId: "99",
      url: "https://shop.test/products/thatcher-sofa",
      title: "Thatcher Sofa",
      brand: "Shop",
      productType: "Sofa",
      images: ["https://cdn.test/first.jpg", "https://cdn.test/second.jpg"],
      variants: [{ title: 'Sofa 72"', sku: "x", price: "3935.00", compareAtPrice: "4400.00", available: true }],
    });
  });

  it("skips products that are missing basics instead of giving up", async () => {
    const log = recordingLog();
    const http = fakeHttp({ "https://shop.test/products.json?limit=250&page=1": list([shopifyProduct(), { id: 5 }, "nonsense", shopifyProduct()]) });
    expect(await collect(shopify({ source: source(), http, log }))).toHaveLength(2);
    expect(log.lines.some((l) => l.includes("skipped 2 products"))).toBe(true);
  });

  it("says so when the store isn't a Shopify store", async () => {
    const missing = fakeHttp({});
    await expect(collect(shopify({ source: source(), http: missing, log: recordingLog() }))).rejects.toThrow(/Is it a Shopify store/);
    const wrongShape = fakeHttp({ "https://shop.test/products.json?limit=250&page=1": "<html>hello</html>" });
    await expect(collect(shopify({ source: source(), http: wrongShape, log: recordingLog() }))).rejects.toThrow(/Is it a Shopify store/);
  });

  it("lets a failure partway through reach the caller", async () => {
    const http = fakeHttp({
      "https://shop.test/products.json?limit=250&page=1": list(Array.from({ length: 250 }, () => shopifyProduct())),
      "https://shop.test/products.json?limit=250&page=2": httpFailure(503),
    });
    const seen: RawProduct[] = [];
    await expect(
      (async () => {
        for await (const p of shopify({ source: source(), http, log: recordingLog() })) seen.push(p);
      })(),
    ).rejects.toThrow(/503/);
    expect(seen).toHaveLength(250);
  });
});

describe("readProductPage", () => {
  it("reads a product, its offers and its category trail", () => {
    const page = readProductPage(productPage({ breadcrumbs: ["Home", "Living Room", "Sofas"] }));
    expect(page).toMatchObject({
      isProduct: true,
      title: "Thatcher Sofa",
      brand: "Shop",
      images: ["https://cdn.test/a.jpg"],
      breadcrumbs: ["Home", "Living Room", "Sofas"],
      variants: [{ price: "1000.00", available: true, sku: "sku-1" }],
    });
  });

  it("reads the options of a product group", () => {
    const html = `<script type="application/ld+json">${JSON.stringify({
      "@type": "ProductGroup",
      name: "Thatcher Sofa",
      category: "Sofas",
      hasVariant: [
        { "@type": "Product", name: 'Thatcher - Sofa 72"', image: "https://cdn.test/72.jpg", offers: { "@type": "Offer", price: "3935.00", availability: "http://schema.org/InStock" } },
        { "@type": "Product", name: 'Thatcher - Sofa 88"', offers: { "@type": "Offer", price: "4195.00", availability: "http://schema.org/OutOfStock" } },
      ],
    })}</script>`;
    const page = readProductPage(html);
    expect(page.variants).toEqual([
      { title: 'Thatcher - Sofa 72"', sku: null, price: "3935.00", available: true },
      { title: 'Thatcher - Sofa 88"', sku: null, price: "4195.00", available: false },
    ]);
    expect(page.images).toEqual(["https://cdn.test/72.jpg"]);
    expect(page.breadcrumbs).toEqual(["Sofas"]);
  });

  it("finds products inside a @graph and treats a price range as its two ends", () => {
    const html = `<script type="application/ld+json">${JSON.stringify({
      "@context": "https://schema.org",
      "@graph": [{ "@type": "WebSite" }, { "@type": ["Product"], name: "X", offers: { "@type": "AggregateOffer", lowPrice: 100, highPrice: 300 } }],
    })}</script>`;
    expect(readProductPage(html).variants.map((v) => v.price)).toEqual([100, 300]);
  });

  it("reads sizes written as schema.org quantities or named properties", () => {
    const html = `<script type="application/ld+json">${JSON.stringify({
      "@type": "Product",
      name: "X",
      width: { "@type": "QuantitativeValue", value: 84, unitCode: "INH" },
      depth: "36 in",
      additionalProperty: [{ "@type": "PropertyValue", name: "Height", value: "32 in" }],
    })}</script>`;
    expect(readProductPage(html).dimensions).toEqual({ widthCm: 213.4, depthCm: 91.4, heightCm: 81.3 });
  });

  it("says when a page isn't a product, and survives broken markup", () => {
    expect(readProductPage("<html><body>About us</body></html>").isProduct).toBe(false);
    expect(readProductPage('<script type="application/ld+json">{ not json</script>').isProduct).toBe(false);
  });
});

describe("readPageSize", () => {
  it("prefers sizes in the markup, then falls back on the words on the page", () => {
    expect(readPageSize(productPage({ text: 'Overall: 84"W x 36"D x 32"H' }), "in")).toEqual({ dimensions: { widthCm: 213.4, depthCm: 91.4, heightCm: 81.3 }, from: "page" });
    const structured = productPage({ extra: { width: "100 cm", depth: "50 cm" }, text: 'Width: 1"' });
    expect(readPageSize(structured, "in")).toEqual({ dimensions: { widthCm: 100, depthCm: 50, heightCm: null }, from: "structured" });
    expect(readPageSize(productPage({ text: "Lovely." }), "in")).toBeNull();
  });

  it("reads the real wording of a store page", () => {
    const page = productPage({ text: '<div>Dimensions Back Height : 30" Seat Height : 19" Seat Depth : 26" Depth : 41" Length : Select from 64", 78" or 88"</div>' });
    expect(readPageSize(page, "in")?.dimensions).toEqual({ widthCm: null, depthCm: 104.1, heightCm: 76.2 });
  });
});

describe("sitemap adapter", () => {
  const stores = (extra: Record<string, string | Error> = {}) =>
    fakeHttp({
      "https://shop.test/sitemap.xml": `<sitemapindex><sitemap><loc>https://shop.test/sitemap-products.xml</loc></sitemap><sitemap><loc>https://shop.test/sitemap-pages.xml</loc></sitemap></sitemapindex>`,
      "https://shop.test/sitemap-products.xml": `<urlset>
        <url><loc>https://shop.test/products/aria-sofa</loc></url>
        <url><loc>https://shop.test/products/oslo-desk</loc></url>
        <url><loc>https://elsewhere.test/products/not-ours</loc></url>
        <url><loc>https://shop.test/about</loc></url>
      </urlset>`,
      "https://shop.test/sitemap-pages.xml": `<urlset><url><loc>https://shop.test/pages/contact</loc></url></urlset>`,
      "https://shop.test/products/aria-sofa": productPage({ name: "Aria Sofa", text: 'Dimensions: 84"W x 36"D x 32"H' }),
      "https://shop.test/products/oslo-desk": productPage({ name: "Oslo Desk", price: "450.00", breadcrumbs: ["Home", "Desks"] }),
      ...extra,
    });
  const run = (http: ReturnType<typeof stores>, overrides = {}) => collect(sitemap({ source: source({ type: "sitemap", ...overrides }), http, log: recordingLog() }));

  it("follows the sitemap to the product pages of this store only", async () => {
    const http = stores();
    const found = await run(http);
    expect(found.map((p) => p.title)).toEqual(["Aria Sofa", "Oslo Desk"]);
    expect(http.requests).not.toContain("https://elsewhere.test/products/not-ours");
    expect(http.requests).not.toContain("https://shop.test/about");
    expect(found[0]).toMatchObject({ externalId: "products/aria-sofa", url: "https://shop.test/products/aria-sofa", breadcrumbs: ["Home", "Sofas"] });
  });

  it("takes sizes from the words on the page and says that is where they came from", async () => {
    const [sofa, desk] = await run(stores());
    expect(sofa).toMatchObject({ dimensions: { widthCm: 213.4, depthCm: 91.4, heightCm: 81.3 }, dimensionsFrom: "page" });
    expect(desk!.dimensions).toBeNull();
  });

  it("uses the pattern and limits it was given", async () => {
    const http = stores();
    expect(await run(http, { productUrlPattern: "oslo", maxPages: 5 })).toHaveLength(1);
    expect(await run(stores(), { maxPages: 1 })).toHaveLength(1);
  });

  it("skips pages that aren't products or can't be read, and keeps going", async () => {
    const http = stores({ "https://shop.test/products/aria-sofa": "<html>No product markup</html>", "https://shop.test/products/oslo-desk": httpFailure(500) });
    expect(await run(http)).toEqual([]);
  });

  it("goes around pages that robots.txt asks it to stay out of", async () => {
    const http = stores({ "https://shop.test/products/aria-sofa": new RobotsError("robots.txt asks bots not to fetch /products/aria-sofa") });
    expect((await run(http)).map((p) => p.title)).toEqual(["Oslo Desk"]);
  });

  it("gives up on a store whose pages keep failing", async () => {
    const urls = Array.from({ length: 30 }, (_, i) => `https://shop.test/products/p${i}`);
    const http = fakeHttp({
      "https://shop.test/sitemap.xml": `<urlset>${urls.map((u) => `<url><loc>${u}</loc></url>`).join("")}</urlset>`,
      ...Object.fromEntries(urls.map((u) => [u, httpFailure(500)])),
    });
    await expect(run(http)).rejects.toThrow(/500/);
    expect(http.requests.length).toBeLessThan(30);
  });

  it("fails clearly when the sitemap itself is missing", async () => {
    await expect(run(fakeHttp({}))).rejects.toThrow(/sitemap/);
  });
});
