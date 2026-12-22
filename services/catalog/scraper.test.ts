import { beforeEach, describe, expect, it } from "vitest";
import type { Adapter } from "./adapters/types.ts";
import { CatalogDb } from "./db.ts";
import { RobotsError } from "./http.ts";
import { scrapeSource } from "./scraper.ts";
import { fakeHttp, httpFailure, productPage, recordingLog, shopifyProduct, source } from "./testing.ts";
import type { RawProduct } from "./types.ts";

let db: CatalogDb;
let clock: number;
beforeEach(() => {
  db = new CatalogDb(":memory:");
  clock = Date.parse("2026-12-01T00:00:00.000Z");
});
const now = () => new Date((clock += 1000));

const listUrl = "https://shop.test/products.json?limit=250&page=1";
const store = (products: unknown[], extra: Record<string, string | Error> = {}) => fakeHttp({ [listUrl]: JSON.stringify({ products }), ...extra });
const run = (http: ReturnType<typeof fakeHttp>, overrides = {}, adapters?: Parameters<typeof scrapeSource>[1]["adapters"]) =>
  scrapeSource(source(overrides), { db, http, log: recordingLog(), now, adapters });

/** An adapter that yields these products, then fails with `error` if given. */
const adapterOf =
  (raws: RawProduct[], error?: Error): Adapter =>
  async function* () {
    yield* raws;
    if (error) throw error;
  };

const raw = (n: number, overrides: Partial<RawProduct> = {}): RawProduct => ({
  externalId: String(n),
  url: `https://shop.test/products/p${n}`,
  title: `Sofa ${n}`,
  productType: "Sofa",
  images: [],
  variants: [{ title: null, price: "100.00", available: true }],
  ...overrides,
});

describe("scrapeSource", () => {
  it("saves a store's furniture, leaves out the rest and records what happened", async () => {
    const http = store([
      shopifyProduct({ id: 1, title: "Thatcher Sofa" }),
      shopifyProduct({ id: 2, title: "Hudsonia Carbon", product_type: "Fabric Sample" }),
      shopifyProduct({ id: 3, title: "Atten Dresser", product_type: "Clearance" }),
    ]);
    const result = await run(http);
    expect(result).toMatchObject({ status: "success", seen: 3, saved: 2, skipped: 1, deactivated: 0, error: null });
    expect(db.query({ limit: 10, offset: 0, sort: "name" }).items.map((p) => [p.id, p.category])).toEqual([
      ["shop:3", "dresser"],
      ["shop:1", "sofa"],
    ]);
  });

  it("hides products a store stops listing", async () => {
    await run(store([shopifyProduct({ id: 1 }), shopifyProduct({ id: 2 })]));
    const second = await run(store([shopifyProduct({ id: 1 })]));
    expect(second.deactivated).toBe(1);
    expect(db.get("shop:2")).toBeNull();
    expect(db.get("shop:1")).not.toBeNull();
  });

  it("hides a product that stops being furniture, such as one the store relabels as a sample", async () => {
    await run(store([shopifyProduct({ id: 1, title: "Mystery", product_type: "Sofa" })]));
    await run(store([shopifyProduct({ id: 1, title: "Mystery", product_type: "Fabric Sample" })]));
    expect(db.get("shop:1")).toBeNull();
  });

  it("keeps the catalog when a run fails before it starts, and says why", async () => {
    await run(store([shopifyProduct({ id: 1 })]));
    const failed = await run(fakeHttp({ [listUrl]: httpFailure(503) }));
    expect(failed).toMatchObject({ status: "failed", saved: 0, deactivated: 0 });
    expect(failed.error).toMatch(/503/);
    expect(db.get("shop:1")).not.toBeNull();
  });

  it("keeps what it saved and hides nothing when a run breaks partway", async () => {
    await run(store([shopifyProduct({ id: 1 }), shopifyProduct({ id: 2 })]));
    const partial = await run(fakeHttp({}), {}, { shopify: adapterOf([raw(1)], new Error("connection reset")) });
    expect(partial).toMatchObject({ status: "partial", saved: 1, deactivated: 0, error: "connection reset" });
    // Product 2 wasn't seen, but the run didn't finish, so it can't be said to be gone.
    expect(db.get("shop:2")).not.toBeNull();
  });

  it("saves in groups, so a long read fills the catalog as it goes", async () => {
    const seenWhileReading: number[] = [];
    const adapter: Adapter = async function* () {
      for (let n = 1; n <= 250; n++) {
        if (n === 150) seenWhileReading.push(db.productCount());
        yield raw(n);
      }
    };
    await run(fakeHttp({}), {}, { shopify: adapter });
    expect(seenWhileReading[0]).toBeGreaterThanOrEqual(100);
    expect(db.productCount()).toBe(250);
  });

  it("does not hide most of a catalog because one read came back nearly empty", async () => {
    const many = Array.from({ length: 30 }, (_, i) => raw(i + 1));
    await run(fakeHttp({}), {}, { shopify: adapterOf(many) });
    const log = recordingLog();
    const shrunk = await scrapeSource(source(), { db, http: fakeHttp({}), log, now, adapters: { shopify: adapterOf(many.slice(0, 5)) } });
    expect(shrunk).toMatchObject({ status: "partial", saved: 5, deactivated: 0 });
    expect(shrunk.error).toMatch(/only 5 furniture products where 30/);
    expect(db.productCount()).toBe(30);
    expect(log.lines.some((l) => l.startsWith("warn"))).toBe(true);
  });

  it("does hide products when a small catalog really shrinks", async () => {
    await run(fakeHttp({}), {}, { shopify: adapterOf([raw(1), raw(2), raw(3)]) });
    const shrunk = await run(fakeHttp({}), {}, { shopify: adapterOf([raw(1)]) });
    expect(shrunk).toMatchObject({ status: "success", deactivated: 2 });
  });

  it("carries on past a product it can't make sense of", async () => {
    const broken = { ...raw(2), variants: null as unknown as RawProduct["variants"] };
    const result = await run(fakeHttp({}), {}, { shopify: adapterOf([raw(1), broken, raw(3)]) });
    expect(result).toMatchObject({ status: "success", seen: 3, saved: 2, skipped: 1 });
  });

  it("is unbothered by a product it saw before and finds again unchanged", async () => {
    const http = () => store([shopifyProduct({ id: 1 })]);
    await run(http());
    const before = db.get("shop:1")!;
    await run(http());
    expect(db.get("shop:1")).toMatchObject({ updatedAt: before.updatedAt, firstSeenAt: before.firstSeenAt });
  });
});

describe("finding sizes on product pages", () => {
  const page = (text: string) => productPage({ text });
  const withPages = (pages: Record<string, string | Error>) => store([shopifyProduct({ id: 1, handle: "one" }), shopifyProduct({ id: 2, handle: "two" })], pages);
  const on = { detailPages: true, maxDetailPages: 10 };

  it("is off unless the store asks for it", async () => {
    const http = withPages({ "https://shop.test/products/one": page('Overall: 84"W x 36"D x 32"H') });
    await run(http);
    expect(http.requests.filter((u) => u.includes("/products/"))).toEqual([]);
  });

  it("opens the pages of products with no size and keeps the sizes it finds", async () => {
    const http = withPages({ "https://shop.test/products/one": page('Overall: 84"W x 36"D x 32"H'), "https://shop.test/products/two": page("Lovely.") });
    const result = await run(http, on);
    expect(result.sized).toBe(1);
    expect(db.get("shop:1")).toMatchObject({ dimensions: { widthCm: 213.4, depthCm: 91.4, heightCm: 81.3 }, dimensionsSource: "page" });
    expect(db.get("shop:2")!.dimensions.widthCm).toBeNull();
  });

  it("doesn't open a page for a product whose size the listing already gave", async () => {
    const http = store([shopifyProduct({ id: 1, handle: "one", body_html: 'Overall: 84"W x 36"D x 32"H' })]);
    await run(http, on);
    expect(http.requests.filter((u) => u.includes("/products/"))).toEqual([]);
  });

  it("opens each page once, then waits a couple of weeks before looking again", async () => {
    const http = withPages({});
    await run(http, on);
    await run(http, on);
    expect(http.requests.filter((u) => u.endsWith("/products/one"))).toHaveLength(1);
    clock += 15 * 86_400_000;
    await run(http, on);
    expect(http.requests.filter((u) => u.endsWith("/products/one"))).toHaveLength(2);
  });

  it("stops at the limit, and carries on from there next time", async () => {
    const http = withPages({});
    await run(http, { ...on, maxDetailPages: 1 });
    expect(http.requests.filter((u) => u.includes("/products/"))).toHaveLength(1);
    await run(http, { ...on, maxDetailPages: 1 });
    expect(http.requests.filter((u) => u.includes("/products/"))).toHaveLength(2);
  });

  it("does not fail the run when a page can't be read", async () => {
    const http = withPages({ "https://shop.test/products/one": httpFailure(500) as unknown as string });
    const result = await run(http, on);
    expect(result.status).toBe("success");
    expect(db.get("shop:1")).not.toBeNull();
  });

  it("leaves pages alone that robots.txt asks it not to fetch", async () => {
    const http = withPages({ "https://shop.test/products/one": new RobotsError("robots.txt asks bots not to fetch /products/one") as unknown as string });
    const result = await run(http, on);
    expect(result.status).toBe("success");
    // Marked as looked at, so it is not tried again until the retry time has passed.
    expect(db.productsNeedingSize("shop", new Date(clock - 86_400_000).toISOString(), 10).map((p) => p.id)).not.toContain("shop:1");
  });

  it("doesn't open pages when the read of the store itself broke", async () => {
    const http = fakeHttp({});
    await run(http, on, { shopify: adapterOf([raw(1)], new Error("boom")) });
    expect(http.requests).toEqual([]);
  });
});
