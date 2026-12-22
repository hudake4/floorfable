import { describe, expect, it } from "vitest";

import { RobotsError } from "../http.ts";
import { fakeHttp, httpFailure, productPage, recordingLog, shopifyProduct, source } from "../testing.ts";
import type { RawProduct } from "../types.ts";
import { readProductPage } from "./page.ts";
import { shopify } from "./shopify.ts";
import { externalIdOf, sitemap } from "./sitemap.ts";
import type { ScanReport } from "./types.ts";

async function read(
  generator: AsyncGenerator<RawProduct, ScanReport>,
): Promise<{ found: RawProduct[]; report: ScanReport }> {
  const found: RawProduct[] = [];
  for (;;) {
    const next = await generator.next();
    if (next.done) {
      return { found, report: next.value };
    }
    found.push(next.value);
  }
}
const collect = async (generator: AsyncGenerator<RawProduct, ScanReport>) => (await read(generator)).found;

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
    const http = fakeHttp({
      "https://shop.test/products.json?limit=250&page=1": list([
        shopifyProduct(),
        { id: 5 },
        "nonsense",
        shopifyProduct(),
      ]),
    });
    const { found, report } = await read(shopify({ source: source(), http, log }));
    expect(found).toHaveLength(2);
    // One had an id, so it is known to be on sale. The other could be anything, so nothing may be taken as gone.
    expect(report).toMatchObject({ complete: false, stillListed: ["5"] });
    expect(log.lines.some((l) => l.includes("skipped 2 products"))).toBe(true);
  });

  it("says so when the store isn't a Shopify store", async () => {
    const missing = fakeHttp({});
    await expect(collect(shopify({ source: source(), http: missing, log: recordingLog() }))).rejects.toThrow(
      /Is it a Shopify store/,
    );
    const wrongShape = fakeHttp({ "https://shop.test/products.json?limit=250&page=1": "<html>hello</html>" });
    await expect(collect(shopify({ source: source(), http: wrongShape, log: recordingLog() }))).rejects.toThrow(
      /Is it a Shopify store/,
    );
  });

  it("lets a failure partway through reach the caller", async () => {
    const http = fakeHttp({
      "https://shop.test/products.json?limit=250&page=1": list(Array.from({ length: 250 }, () => shopifyProduct())),
      "https://shop.test/products.json?limit=250&page=2": httpFailure(503),
    });
    const seen: RawProduct[] = [];
    await expect(
      (async () => {
        for await (const p of shopify({ source: source(), http, log: recordingLog() })) {
          seen.push(p);
        }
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
        {
          "@type": "Product",
          name: 'Thatcher - Sofa 72"',
          image: "https://cdn.test/72.jpg",
          offers: { "@type": "Offer", price: "3935.00", availability: "http://schema.org/InStock" },
        },
        {
          "@type": "Product",
          name: 'Thatcher - Sofa 88"',
          offers: { "@type": "Offer", price: "4195.00", availability: "http://schema.org/OutOfStock" },
        },
      ],
    })}</script>`;
    const page = readProductPage(html);
    expect(page.variants).toEqual([
      {
        externalId: null,
        title: 'Thatcher - Sofa 72"',
        sku: null,
        price: "3935.00",
        currency: null,
        available: true,
        dimensions: null,
      },
      {
        externalId: null,
        title: 'Thatcher - Sofa 88"',
        sku: null,
        price: "4195.00",
        currency: null,
        available: false,
        dimensions: null,
      },
    ]);
    expect(page.images).toEqual(["https://cdn.test/72.jpg"]);
    expect(page.breadcrumbs).toEqual(["Sofas"]);
  });

  it("finds products inside a @graph and takes the low end of a price range", () => {
    const html = `<script type="application/ld+json">${JSON.stringify({
      "@context": "https://schema.org",
      "@graph": [
        { "@type": "WebSite" },
        { "@type": ["Product"], name: "X", offers: { "@type": "AggregateOffer", lowPrice: 100, highPrice: 300 } },
      ],
    })}</script>`;
    expect(readProductPage(html).variants.map((v) => v.price)).toEqual([100]);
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

  it("keeps each option's own size, currency and Shopify id", () => {
    const child = (id: number, width: number) => ({
      "@type": "Product",
      name: `S${id}`,
      width: { value: width, unitCode: "CMT" },
      offers: { "@type": "Offer", price: 1, priceCurrency: "CAD", url: `https://shop.test/products/s?variant=${id}` },
    });
    const page = readProductPage(
      `<script type="application/ld+json">${JSON.stringify({ "@type": "ProductGroup", name: "S", hasVariant: [child(1, 180), child(2, 220)] })}</script>`,
    );
    expect(page.variants.map((v) => [v.externalId, v.currency, v.dimensions?.widthCm])).toEqual([
      ["1", "CAD", 180],
      ["2", "CAD", 220],
    ]);
  });

  it("says when a page isn't a product, and survives broken markup", () => {
    expect(readProductPage("<html><body>About us</body></html>").isProduct).toBe(false);
    expect(readProductPage('<script type="application/ld+json">{ not json</script>').isProduct).toBe(false);
  });
});

describe("the size section of a page", () => {
  const sizeText = (body: string) =>
    readProductPage(`<html><body class="cart-drawer-ready"><main>${body}</main></body></html>`).sizeText;

  it("reads what is under a dimensions heading or in a description, and nothing else", () => {
    const text = sizeText(`
      <div class="product-description" style="width: 100%; height: 100%">Overall: 84"W x 36"D x 32"H</div>
      <div class="[&>img]:w-full" data-x="a > b"><h3>Dimensions</h3><ul><li>Depth: 36"</li></ul></div>
      <section class="related-products"><div class="product-description">62"W x 38"D x 34"H</div></section>
      <div class="faq"><h3>Dimensions</h3><p>The King is 89" wide</p></div>
      <p>You need a room 120" x 144"</p><style>.a{width:100px}</style>`);
    expect(text).toContain('84"W x 36"D x 32"H');
    expect(text).toContain('Depth: 36"');
    expect(text).not.toMatch(/62|89|120|100/);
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
      "https://shop.test/products/aria-sofa": productPage({
        name: "Aria Sofa",
        text: 'Dimensions: 84"W x 36"D x 32"H',
      }),
      "https://shop.test/products/oslo-desk": productPage({
        name: "Oslo Desk",
        price: "450.00",
        breadcrumbs: ["Home", "Desks"],
      }),
      ...extra,
    });
  const run = async (http: ReturnType<typeof stores>, overrides = {}) =>
    collect(sitemap({ source: source({ type: "sitemap", ...overrides }), http, log: recordingLog() }));

  it("follows the sitemap to the product pages of this store only", async () => {
    const http = stores();
    const found = await run(http);
    expect(found.map((p) => p.title)).toEqual(["Aria Sofa", "Oslo Desk"]);
    expect(http.requests).not.toContain("https://elsewhere.test/products/not-ours");
    expect(http.requests).not.toContain("https://shop.test/about");
    expect(found[0]).toMatchObject({
      externalId: "products/aria-sofa",
      url: "https://shop.test/products/aria-sofa",
      breadcrumbs: ["Home", "Sofas"],
    });
  });

  it("hands on the words around the size, and says it read the page itself", async () => {
    const [sofa] = await run(
      stores({
        "https://shop.test/products/aria-sofa": productPage({
          name: "Aria Sofa",
          text: '<div class="dimensions">84"W x 36"D x 32"H</div>',
        }),
      }),
    );
    expect(sofa).toMatchObject({ sizeText: '84"W x 36"D x 32"H', fromPage: true });
  });

  it("only calls a reading complete when it saw the whole store", async () => {
    const report = async (extra: Record<string, string | Error> = {}, overrides = {}) =>
      (
        await read(
          sitemap({ source: source({ type: "sitemap", ...overrides }), http: stores(extra), log: recordingLog() }),
        )
      ).report;
    expect(await report()).toMatchObject({ complete: true, stillListed: [] });
    expect(await report({}, { maxPages: 1 })).toMatchObject({ complete: false, stillListed: ["products/oslo-desk"] });
    expect(await report({ "https://shop.test/sitemap-pages.xml": httpFailure(503) })).toMatchObject({
      complete: false,
    });
    expect(await report({ "https://shop.test/sitemap-pages.xml": "<html>Checking your browser</html>" })).toMatchObject(
      { complete: false },
    );
    expect(await report({ "https://shop.test/products/aria-sofa": httpFailure(500) })).toMatchObject({
      complete: true,
      stillListed: ["products/aria-sofa"],
    });
  });

  it("stops soon after a store starts refusing it", async () => {
    const urls = Array.from({ length: 200 }, (_, i) => `https://shop.test/products/p${i}`);
    const http = fakeHttp({
      "https://shop.test/sitemap.xml": `<urlset>${urls.map((u) => `<url><loc>${u}</loc></url>`).join("")}</urlset>`,
      ...Object.fromEntries(urls.map((u) => [u, { status: 403 }])),
    });
    await expect(run(http)).rejects.toThrow(/refusing us/);
    expect(http.requests).toHaveLength(6);
  });

  it("tells products apart by the query when that is where the id is", () => {
    expect(externalIdOf("https://shop.test/product?id=1&utm_source=x")).toBe("product?id=1");
    expect(externalIdOf("https://shop.test/product?id=2")).not.toBe(externalIdOf("https://shop.test/product?id=1"));
  });

  it("uses the pattern and limits it was given", async () => {
    const http = stores();
    expect(await run(http, { productUrlPattern: "oslo", maxPages: 5 })).toHaveLength(1);
    expect(await run(stores(), { maxPages: 1 })).toHaveLength(1);
  });

  it("skips pages that aren't products or can't be read, and keeps going", async () => {
    const http = stores({
      "https://shop.test/products/aria-sofa": "<html>No product markup</html>",
      "https://shop.test/products/oslo-desk": httpFailure(500),
    });
    expect(await run(http)).toEqual([]);
  });

  it("goes around pages that robots.txt asks it to stay out of", async () => {
    const http = stores({
      "https://shop.test/products/aria-sofa": new RobotsError(
        "robots.txt asks bots not to fetch /products/aria-sofa",
        true,
      ),
    });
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
