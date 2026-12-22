import { beforeEach, describe, expect, it } from "vitest";
import { createApi } from "./api.ts";
import { CatalogDb } from "./db.ts";
import { Scheduler } from "./scheduler.ts";
import { recordingLog, record, source } from "./testing.ts";

const T1 = "2026-12-01T00:00:00.000Z";
const sources = [source({ id: "a", name: "Alpha" }), source({ id: "b", name: "Beta" }), source({ id: "off", name: "Off", enabled: false })];

let db: CatalogDb;
let refreshed: string[];
let scheduler: Scheduler;

beforeEach(() => {
  db = new CatalogDb(":memory:");
  refreshed = [];
  scheduler = new Scheduler({ db, sources, refreshMs: 1e9, retryMs: 1e9, log: recordingLog(), run: async (s) => void refreshed.push(s.id) });
  db.upsertProducts(
    [
      record({ id: "a:1", source: "a", title: "Aria Sofa", category: "sofa", priceCents: 199900, priceMaxCents: 249900, compareAtCents: 229900, dimensions: { widthCm: 220, depthCm: 95, heightCm: 80 }, dimensionsSource: "page", images: ["https://cdn.test/1.jpg"], variants: [{ title: "Linen", sku: "x", priceCents: 199900, inStock: true }] }),
      record({ id: "a:2", source: "a", title: "Bowen Sofa", category: "sofa", priceCents: 99900 }),
      record({ id: "b:1", source: "b", title: "Cora Coffee Table", category: "coffee-table", priceCents: 30000, dimensions: { widthCm: 100, depthCm: 60, heightCm: 40 }, dimensionsSource: "description" }),
      record({ id: "b:/products/odd id", source: "b", title: "Odd Desk", category: "desk", priceCents: null }),
    ],
    T1,
  );
});

type Options = { token?: string | null; loopbackOnly?: boolean; withScheduler?: boolean };
const api = ({ token = null, loopbackOnly = false, withScheduler = true }: Options = {}) => createApi({ db, sources, scheduler: withScheduler ? scheduler : null, token, loopbackOnly, now: () => new Date(T1) });
const call = async (handler: ReturnType<typeof api>, path: string, init?: RequestInit & { headers?: Record<string, string> }) => {
  const response = await handler(new Request(`http://localhost:4100${path}`, init));
  const text = await response.text();
  return { status: response.status, headers: response.headers, body: text ? JSON.parse(text) : null };
};
const titles = (body: { items: { title: string }[] }) => body.items.map((p) => p.title);

describe("GET /v1/products", () => {
  it("lists products the way the app wants to show them", async () => {
    const { status, body } = await call(api(), "/v1/products?sort=name&limit=1");
    expect(status).toBe(200);
    expect(body).toMatchObject({ total: 4, limit: 1, offset: 0 });
    expect(body.items[0]).toEqual({
      id: "a:1",
      source: "a",
      url: "https://shop.test/products/a-1",
      title: "Aria Sofa",
      brand: "Shop",
      description: null,
      category: { slug: "sofa", label: "Sofas", group: "seating" },
      price: { amount: 1999, max: 2499, compareAt: 2299, currency: "USD" },
      dimensions: { widthCm: 220, depthCm: 95, heightCm: 80, source: "page" },
      inStock: true,
      images: ["https://cdn.test/1.jpg"],
      variants: [{ title: "Linen", sku: "x", price: 1999, inStock: true }],
      firstSeenAt: T1,
      updatedAt: T1,
    });
  });

  it("shows no price and no size as null rather than zero", async () => {
    const { body } = await call(api(), "/v1/products?q=odd");
    expect(body.items[0]).toMatchObject({ price: null, dimensions: null });
  });

  it("filters by category, group, store and search", async () => {
    const handler = api();
    expect(titles((await call(handler, "/v1/products?category=sofa&sort=name")).body)).toEqual(["Aria Sofa", "Bowen Sofa"]);
    expect(titles((await call(handler, "/v1/products?category=sofa,desk&sort=name")).body)).toEqual(["Aria Sofa", "Bowen Sofa", "Odd Desk"]);
    expect(titles((await call(handler, "/v1/products?group=tables&sort=name")).body)).toEqual(["Cora Coffee Table", "Odd Desk"]);
    expect(titles((await call(handler, "/v1/products?group=tables&category=desk")).body)).toEqual(["Odd Desk"]);
    expect(titles((await call(handler, "/v1/products?group=seating&category=desk")).body)).toEqual([]);
    expect(titles((await call(handler, "/v1/products?source=b&sort=name")).body)).toEqual(["Cora Coffee Table", "Odd Desk"]);
    expect(titles((await call(handler, "/v1/products?q=cora")).body)).toEqual(["Cora Coffee Table"]);
  });

  it("filters by price in dollars and by the room a piece takes in centimetres", async () => {
    const handler = api();
    expect(titles((await call(handler, "/v1/products?minPrice=1000&sort=name")).body)).toEqual(["Aria Sofa"]);
    expect(titles((await call(handler, "/v1/products?maxPrice=999&sort=name")).body)).toEqual(["Bowen Sofa", "Cora Coffee Table"]);
    expect(titles((await call(handler, "/v1/products?maxWidth=150&maxDepth=70")).body)).toEqual(["Cora Coffee Table"]);
    expect(titles((await call(handler, "/v1/products?hasDimensions=true&sort=name")).body)).toEqual(["Aria Sofa", "Cora Coffee Table"]);
    expect(titles((await call(handler, "/v1/products?inStock=false")).body)).toEqual([]);
  });

  it("sorts by price and pages through results", async () => {
    const handler = api();
    expect(titles((await call(handler, "/v1/products?sort=price_asc")).body)).toEqual(["Cora Coffee Table", "Bowen Sofa", "Aria Sofa", "Odd Desk"]);
    const second = await call(handler, "/v1/products?sort=price_asc&limit=2&offset=2");
    expect(titles(second.body)).toEqual(["Aria Sofa", "Odd Desk"]);
    expect(second.body.total).toBe(4);
  });

  it("turns away options it doesn't understand instead of quietly ignoring them", async () => {
    const handler = api();
    const typo = await call(handler, "/v1/products?maxWidht=100");
    expect(typo.status).toBe(400);
    expect(typo.body.error).toMatch(/Unknown option: maxWidht/);
    expect((await call(handler, "/v1/products?category=sofaa")).body.error).toMatch(/Unknown category: sofaa/);
    expect((await call(handler, "/v1/products?group=chairs")).body.error).toMatch(/Unknown group: chairs/);
    expect((await call(handler, "/v1/products?source=zzz")).body.error).toMatch(/Unknown source: zzz/);
    expect((await call(handler, "/v1/products?minPrice=-5")).status).toBe(400);
    expect((await call(handler, "/v1/products?minPrice=")).status).toBe(400);
    expect((await call(handler, "/v1/products?limit=0")).status).toBe(400);
    expect((await call(handler, "/v1/products?limit=101")).status).toBe(400);
    expect((await call(handler, "/v1/products?offset=-1")).status).toBe(400);
    expect((await call(handler, "/v1/products?sort=cheapest")).status).toBe(400);
    expect((await call(handler, "/v1/products?inStock=maybe")).status).toBe(400);
  });

  it("only reads", async () => {
    expect((await call(api(), "/v1/products", { method: "POST" })).status).toBe(405);
  });
});

describe("GET /v1/products/:id", () => {
  it("gives one product", async () => {
    const { status, body } = await call(api(), "/v1/products/a:1");
    expect(status).toBe(200);
    expect(body.product).toMatchObject({ id: "a:1", title: "Aria Sofa" });
  });

  it("finds ids with slashes and spaces in them", async () => {
    const { status, body } = await call(api(), `/v1/products/${encodeURIComponent("b:/products/odd id")}`);
    expect(status).toBe(200);
    expect(body.product.title).toBe("Odd Desk");
  });

  it("says when a product is gone", async () => {
    expect((await call(api(), "/v1/products/a:nope")).status).toBe(404);
    db.deactivateUnseen("a", "9999");
    expect((await call(api(), "/v1/products/a:1")).status).toBe(404);
    expect((await call(api(), "/v1/products/%E0%A4%A")).status).toBe(400);
  });
});

describe("GET /v1/categories", () => {
  it("lists every category with how many products it has, and the groups", async () => {
    const { body } = await call(api(), "/v1/categories");
    const count = (slug: string) => body.categories.find((c: { slug: string }) => c.slug === slug).count;
    expect(count("sofa")).toBe(2);
    expect(count("coffee-table")).toBe(1);
    expect(count("bed")).toBe(0);
    expect(body.categories[0]).toEqual({ slug: "sofa", label: "Sofas", group: "seating", count: 2 });
    expect(body.groups.find((g: { slug: string }) => g.slug === "tables")).toMatchObject({ label: "Tables & desks", count: 2 });
  });
});

describe("GET /v1/sources", () => {
  it("shows each store and how its last read went", async () => {
    const run = db.startRun("a", T1);
    db.finishRun(run, { status: "success", seen: 5, saved: 4, skipped: 1, deactivated: 0, sized: 2, error: null }, "2026-12-01T00:10:00.000Z");
    const { body } = await call(api(), "/v1/sources");
    const alpha = body.sources.find((s: { id: string }) => s.id === "a");
    expect(alpha).toMatchObject({ name: "Alpha", enabled: true, productCount: 2, lastSuccessAt: "2026-12-01T00:10:00.000Z", running: false });
    expect(alpha.lastRun).toMatchObject({ status: "success", seen: 5, saved: 4, sized: 2 });
    expect(body.sources.find((s: { id: string }) => s.id === "b").lastRun).toBeNull();
    expect(body.sources.find((s: { id: string }) => s.id === "off")).toMatchObject({ enabled: false, nextRunAt: null });
  });
});

describe("POST /v1/refresh", () => {
  it("lines up a store to be read and answers at once", async () => {
    const { status, body } = await call(api(), "/v1/refresh", { method: "POST", body: JSON.stringify({ source: "a" }) });
    expect(status).toBe(202);
    expect(body.queued).toEqual(["a"]);
    await new Promise((r) => setTimeout(r, 5));
    expect(refreshed).toEqual(["a"]);
  });

  it("lines up every enabled store when none is named", async () => {
    expect((await call(api(), "/v1/refresh", { method: "POST" })).body.queued).toEqual(["a", "b"]);
  });

  it("takes the store from the address too", async () => {
    expect((await call(api(), "/v1/refresh?source=b", { method: "POST" })).body.queued).toEqual(["b"]);
  });

  it("turns away what it can't do", async () => {
    const handler = api();
    expect((await call(handler, "/v1/refresh", { method: "POST", body: JSON.stringify({ source: "zzz" }) })).status).toBe(404);
    expect((await call(handler, "/v1/refresh", { method: "POST", body: JSON.stringify({ source: "off" }) })).status).toBe(409);
    expect((await call(handler, "/v1/refresh", { method: "POST", body: "{nope" })).status).toBe(400);
    expect((await call(handler, "/v1/refresh", { method: "POST", body: JSON.stringify({ everything: true }) })).status).toBe(400);
    expect((await call(handler, "/v1/refresh")).status).toBe(405);
    expect((await call(api({ withScheduler: false }), "/v1/refresh", { method: "POST" })).status).toBe(409);
  });
});

describe("GET /health", () => {
  it("answers without a token", async () => {
    const { status, body } = await call(api({ token: "secret" }), "/health");
    expect(status).toBe(200);
    expect(body).toEqual({ ok: true, products: 4, lastRefresh: null, time: T1 });
  });
});

describe("who may ask", () => {
  it("needs the token when one is set", async () => {
    const handler = api({ token: "s3cret" });
    const none = await call(handler, "/v1/categories");
    expect(none.status).toBe(401);
    expect(none.headers.get("www-authenticate")).toBe("Bearer");
    expect((await call(handler, "/v1/categories", { headers: { authorization: "Bearer wrong" } })).status).toBe(401);
    expect((await call(handler, "/v1/categories", { headers: { authorization: "s3cret" } })).status).toBe(401);
    expect((await call(handler, "/v1/categories", { headers: { authorization: "Bearer s3cret" } })).status).toBe(200);
    expect((await call(handler, "/v1/refresh", { method: "POST" })).status).toBe(401);
  });

  it("turns away browsers on other websites when it only listens on this computer", async () => {
    const handler = api({ loopbackOnly: true });
    expect((await call(handler, "/v1/categories", { headers: { "sec-fetch-site": "cross-site" } })).status).toBe(403);
    expect((await call(handler, "/v1/categories", { headers: { "sec-fetch-site": "same-site" } })).status).toBe(403);
    expect((await call(handler, "/v1/categories", { headers: { "sec-fetch-site": "none" } })).status).toBe(200);
    // Our own app's servers send neither header.
    expect((await call(handler, "/v1/categories")).status).toBe(200);
  });

  it("is not fooled by a made-up host name pointed at this computer", async () => {
    const handler = api({ loopbackOnly: true });
    const rebind = await handler(new Request("http://evil.example:4100/v1/categories", { headers: { host: "evil.example:4100" } }));
    expect(rebind.status).toBe(403);
    const fine = await handler(new Request("http://127.0.0.1:4100/v1/categories", { headers: { host: "127.0.0.1:4100" } }));
    expect(fine.status).toBe(200);
  });
});

describe("remembering answers", () => {
  it("gives the same answer an ETag and says 'unchanged' when asked again", async () => {
    const handler = api();
    const first = await call(handler, "/v1/products?category=sofa");
    const etag = first.headers.get("etag")!;
    expect(etag).toMatch(/^W\/"/);
    const again = await call(handler, "/v1/products?category=sofa", { headers: { "if-none-match": etag } });
    expect(again.status).toBe(304);
    expect(again.body).toBeNull();
  });

  it("gives a new answer once the products change", async () => {
    const handler = api();
    const first = await call(handler, "/v1/products?category=sofa");
    db.upsertProducts([record({ id: "a:3", source: "a", title: "Cleo Sofa", category: "sofa" })], T1);
    const second = await call(handler, "/v1/products?category=sofa", { headers: { "if-none-match": first.headers.get("etag")! } });
    expect(second.status).toBe(200);
    expect(second.body.total).toBe(3);
    expect(second.headers.get("etag")).not.toBe(first.headers.get("etag"));
  });

  it("is not fooled into serving one caller's answer to another", async () => {
    const handler = api();
    expect((await call(handler, "/v1/products?category=sofa")).body.total).toBe(2);
    expect((await call(handler, "/v1/products?category=desk")).body.total).toBe(1);
    expect((await call(handler, "/v1/products?category=sofa&limit=1")).body.items).toHaveLength(1);
  });
});

describe("anything else", () => {
  it("says it isn't there", async () => {
    expect((await call(api(), "/")).status).toBe(404);
    expect((await call(api(), "/v1/nothing")).status).toBe(404);
    expect((await call(api(), "/v2/products")).status).toBe(404);
  });

  it("accepts a trailing slash", async () => {
    expect((await call(api(), "/v1/categories/")).status).toBe(200);
  });
});
