import { beforeEach, describe, expect, it } from "vitest";
import { CatalogDb, type ProductQuery } from "./db.ts";
import { record } from "./testing.ts";

let db: CatalogDb;
beforeEach(() => {
  db = new CatalogDb(":memory:");
});

const T1 = "2026-12-01T00:00:00.000Z";
const T2 = "2026-12-02T00:00:00.000Z";
const T3 = "2026-12-03T00:00:00.000Z";
const everything: ProductQuery = { limit: 100, offset: 0 };
const ids = (query: Partial<ProductQuery>) => db.query({ ...everything, sort: "name", ...query }).items.map((p) => p.id);

describe("saving products", () => {
  it("adds products and tells apart what is new, changed and unchanged", () => {
    expect(db.upsertProducts([record({ id: "shop:1" }), record({ id: "shop:2" })], T1)).toEqual({ added: 2, changed: 0, unchanged: 0 });
    expect(db.upsertProducts([record({ id: "shop:1" }), record({ id: "shop:2", contentHash: "new" }), record({ id: "shop:3" })], T2)).toEqual({ added: 1, changed: 1, unchanged: 1 });
  });

  it("stores everything a product has and gives it back", () => {
    const p = record({
      id: "shop:1",
      title: "Atten Dresser",
      brand: "Atten",
      description: "Solid oak.",
      category: "dresser",
      priceCents: 349500,
      priceMaxCents: 399500,
      compareAtCents: 469500,
      dimensions: { widthCm: 150, depthCm: 50, heightCm: 90 },
      dimensionsSource: "description",
      images: ["https://cdn.test/a.jpg"],
      variants: [{ title: "Oak", sku: "a", priceCents: 349500, inStock: false }],
      inStock: false,
    });
    db.upsertProducts([p], T1);
    expect(db.get("shop:1")).toEqual({ ...p, active: true, firstSeenAt: T1, lastSeenAt: T1, updatedAt: T1 });
  });

  it("moves the update time only when something changed", () => {
    db.upsertProducts([record({ id: "shop:1" })], T1);
    db.upsertProducts([record({ id: "shop:1" })], T2);
    expect(db.get("shop:1")).toMatchObject({ firstSeenAt: T1, lastSeenAt: T2, updatedAt: T1 });
    db.upsertProducts([record({ id: "shop:1", contentHash: "changed", priceCents: 5 })], T3);
    expect(db.get("shop:1")).toMatchObject({ firstSeenAt: T1, lastSeenAt: T3, updatedAt: T3, priceCents: 5 });
  });

  it("keeps a size found on a product's page when the listing has none, but takes a size the listing gives", () => {
    db.upsertProducts([record({ id: "shop:1" })], T1);
    db.saveSize("shop:1", { dimensions: { widthCm: 200, depthCm: 90, heightCm: null }, from: "page" }, T1);
    db.upsertProducts([record({ id: "shop:1", contentHash: "again" })], T2);
    expect(db.get("shop:1")).toMatchObject({ dimensions: { widthCm: 200, depthCm: 90, heightCm: null }, dimensionsSource: "page" });

    db.upsertProducts([record({ id: "shop:1", contentHash: "third", dimensions: { widthCm: 210, depthCm: null, heightCm: 80 }, dimensionsSource: "description" })], T3);
    expect(db.get("shop:1")).toMatchObject({ dimensions: { widthCm: 210, depthCm: 90, heightCm: 80 }, dimensionsSource: "description" });
  });

  it("rolls back a group of products if one of them can't be saved", () => {
    const bad = { ...record({ id: "shop:2" }), title: undefined as unknown as string };
    expect(() => db.upsertProducts([record({ id: "shop:1" }), bad], T1)).toThrow();
    expect(db.get("shop:1")).toBeNull();
  });

  it("counts a change in what's saved so remembered answers can tell they are out of date", () => {
    const before = db.generation;
    db.upsertProducts([record({ id: "shop:1" })], T1);
    expect(db.generation).toBeGreaterThan(before);
  });
});

describe("products that disappear", () => {
  it("hides what a store stopped listing, and brings it back if the store does", () => {
    db.upsertProducts([record({ id: "shop:1" }), record({ id: "shop:2" })], T1);
    db.upsertProducts([record({ id: "shop:1" })], T2);
    expect(db.deactivateUnseen("shop", T2)).toBe(1);
    expect(db.get("shop:2")).toBeNull();
    expect(db.get("shop:2", { includeInactive: true })).toMatchObject({ active: false });
    expect(ids({})).toEqual(["shop:1"]);

    db.upsertProducts([record({ id: "shop:2" })], T3);
    expect(db.get("shop:2")).toMatchObject({ active: true, updatedAt: T3 });
  });

  it("only touches the store it was asked about", () => {
    db.upsertProducts([record({ id: "shop:1", source: "shop" }), record({ id: "other:1", source: "other" })], T1);
    db.deactivateUnseen("shop", T2);
    expect(db.get("other:1")).not.toBeNull();
  });

  it("forgets products that have been gone a long time", () => {
    db.upsertProducts([record({ id: "shop:1" })], T1);
    db.deactivateUnseen("shop", T2);
    expect(db.pruneInactive(T1)).toBe(0);
    expect(db.pruneInactive(T3)).toBe(1);
    expect(db.get("shop:1", { includeInactive: true })).toBeNull();
  });
});

describe("finding products", () => {
  beforeEach(() => {
    db.upsertProducts(
      [
        record({ id: "a:1", source: "a", title: "Aria Sofa", brand: "Alpha", category: "sofa", priceCents: 200000, dimensions: { widthCm: 220, depthCm: 95, heightCm: 80 }, inStock: true }),
        record({ id: "a:2", source: "a", title: "Bowen Sofa", brand: "Alpha", category: "sofa", priceCents: 100000, dimensions: { widthCm: 180, depthCm: 90, heightCm: 85 }, inStock: false }),
        record({ id: "b:1", source: "b", title: "Cora Coffee Table", brand: "Beta", category: "coffee-table", priceCents: 30000, dimensions: { widthCm: 100, depthCm: 60, heightCm: 40 } }),
        record({ id: "b:2", source: "b", title: "Dune Desk", brand: "Beta", category: "desk", priceCents: null, dimensions: { widthCm: 140, depthCm: null, heightCm: 75 }, currency: "EUR" }),
        record({ id: "b:3", source: "b", title: "Echo 50% off_chair", brand: "Beta", category: "armchair", priceCents: 90000 }),
      ],
      T1,
    );
  });

  it("filters by category and by store", () => {
    expect(ids({ categories: ["sofa"] })).toEqual(["a:1", "a:2"]);
    expect(ids({ categories: ["sofa", "desk"] })).toEqual(["a:1", "a:2", "b:2"]);
    expect(ids({ sources: ["b"] })).toEqual(["b:1", "b:2", "b:3"]);
    expect(ids({ categories: [] })).toEqual([]);
  });

  it("filters by price, leaving out products with no price", () => {
    expect(ids({ minPriceCents: 100000 })).toEqual(["a:1", "a:2"]);
    expect(ids({ maxPriceCents: 100000 })).toEqual(["a:2", "b:1", "b:3"]);
    expect(ids({ minPriceCents: 30000, maxPriceCents: 100000 })).toEqual(["a:2", "b:1", "b:3"]);
  });

  it("filters by the room a piece will take, leaving out products whose size isn't known", () => {
    expect(ids({ maxWidthCm: 200 })).toEqual(["a:2", "b:1", "b:2"]);
    expect(ids({ maxWidthCm: 200, maxDepthCm: 90 })).toEqual(["a:2", "b:1"]);
    expect(ids({ maxHeightCm: 80 })).toEqual(["a:1", "b:1", "b:2"]);
  });

  it("can ask for products whose footprint is known", () => {
    expect(ids({ hasDimensions: true })).toEqual(["a:1", "a:2", "b:1"]);
  });

  it("filters by stock and currency", () => {
    expect(ids({ inStock: false })).toEqual(["a:2"]);
    expect(ids({ inStock: true, categories: ["sofa"] })).toEqual(["a:1"]);
    expect(ids({ currency: "EUR" })).toEqual(["b:2"]);
  });

  it("searches titles, brands and categories, needing every word", () => {
    expect(ids({ search: "sofa" })).toEqual(["a:1", "a:2"]);
    expect(ids({ search: "alpha" })).toEqual(["a:1", "a:2"]);
    expect(ids({ search: "coffee" })).toEqual(["b:1"]);
    expect(ids({ search: "bowen sofa" })).toEqual(["a:2"]);
    expect(ids({ search: "bowen coffee" })).toEqual([]);
  });

  it("treats search words as plain text, not patterns", () => {
    expect(ids({ search: "%" })).toEqual(["b:3"]);
    expect(ids({ search: "_" })).toEqual(["b:3"]);
    expect(ids({ search: "'; drop table products; --" })).toEqual([]);
    expect(db.productCount()).toBe(5);
  });

  it("sorts, putting products without a price last", () => {
    expect(ids({ sort: "price_asc" })).toEqual(["b:1", "b:3", "a:2", "a:1", "b:2"]);
    expect(ids({ sort: "price_desc" })).toEqual(["a:1", "a:2", "b:3", "b:1", "b:2"]);
    expect(ids({ sort: "name" })).toEqual(["a:1", "a:2", "b:1", "b:2", "b:3"]);
  });

  it("shows the newest first by default", () => {
    db.upsertProducts([record({ id: "c:1", source: "c", title: "Fresh" })], T2);
    expect(db.query({ ...everything }).items[0]!.id).toBe("c:1");
  });

  it("pages through results and counts them all", () => {
    const page = db.query({ ...everything, sort: "name", limit: 2, offset: 2 });
    expect(page.items.map((p) => p.id)).toEqual(["b:1", "b:2"]);
    expect(page.total).toBe(5);
    expect(db.query({ ...everything, limit: 2, offset: 10 })).toMatchObject({ items: [], total: 5 });
  });

  it("only shows what is currently listed", () => {
    db.deactivateUnseen("a", "9999");
    expect(db.query(everything).total).toBe(3);
  });

  it("counts categories and stores", () => {
    expect(Object.fromEntries(db.categoryCounts())).toEqual({ sofa: 2, "coffee-table": 1, desk: 1, armchair: 1 });
    expect(Object.fromEntries(db.sourceCounts())).toEqual({ a: 2, b: 3 });
  });
});

describe("looking for sizes on pages", () => {
  it("offers products with no footprint, least recently looked at first, and not twice soon", () => {
    db.upsertProducts(
      [
        record({ id: "shop:sized", dimensions: { widthCm: 100, depthCm: 50, heightCm: null } }),
        record({ id: "shop:never" }),
        record({ id: "shop:old" }),
        record({ id: "shop:recent" }),
        record({ id: "other:1", source: "other" }),
      ],
      T1,
    );
    db.saveSize("shop:old", null, "2026-11-01T00:00:00.000Z");
    db.saveSize("shop:recent", null, "2026-12-20T00:00:00.000Z");
    expect(db.productsNeedingSize("shop", "2026-12-10T00:00:00.000Z", 10).map((p) => p.id)).toEqual(["shop:never", "shop:old"]);
    expect(db.productsNeedingSize("shop", "2026-12-10T00:00:00.000Z", 1)).toHaveLength(1);
  });

  it("keeps a size found there", () => {
    db.upsertProducts([record({ id: "shop:1", dimensions: { widthCm: null, depthCm: null, heightCm: 80 }, dimensionsSource: "description" })], T1);
    db.saveSize("shop:1", { dimensions: { widthCm: 200, depthCm: 90, heightCm: 75 }, from: "page" }, T2);
    // A size already known stays; the missing ones are filled in.
    expect(db.get("shop:1")).toMatchObject({ dimensions: { widthCm: 200, depthCm: 90, heightCm: 80 }, dimensionsSource: "description" });
  });
});

describe("runs", () => {
  it("records a run from start to finish", () => {
    const id = db.startRun("shop", T1);
    expect(db.lastRun("shop")).toMatchObject({ id, status: "running", finishedAt: null });
    db.finishRun(id, { status: "success", seen: 10, saved: 8, skipped: 2, deactivated: 1, sized: 3, error: null }, T2);
    expect(db.lastRun("shop")).toEqual({ id, source: "shop", startedAt: T1, finishedAt: T2, status: "success", seen: 10, saved: 8, skipped: 2, deactivated: 1, sized: 3, error: null });
    expect(db.lastSuccess("shop")?.id).toBe(id);
    expect(db.lastRefresh()).toBe(T2);
  });

  it("tells the last run from the last good one", () => {
    const good = db.startRun("shop", T1);
    db.finishRun(good, { status: "success", seen: 1, saved: 1, skipped: 0, deactivated: 0, sized: 0, error: null }, T1);
    const bad = db.startRun("shop", T2);
    db.finishRun(bad, { status: "failed", seen: 0, saved: 0, skipped: 0, deactivated: 0, sized: 0, error: "boom" }, T2);
    expect(db.lastRun("shop")?.id).toBe(bad);
    expect(db.lastSuccess("shop")?.id).toBe(good);
  });

  it("marks runs a crash cut off as failed", () => {
    db.startRun("shop", T1);
    expect(db.failInterruptedRuns(T2)).toBe(1);
    expect(db.lastRun("shop")).toMatchObject({ status: "failed", finishedAt: T2 });
    expect(db.failInterruptedRuns(T3)).toBe(0);
  });

  it("knows nothing about a store that was never read", () => {
    expect(db.lastRun("nobody")).toBeNull();
    expect(db.lastSuccess("nobody")).toBeNull();
    expect(db.lastRefresh()).toBeNull();
  });
});
