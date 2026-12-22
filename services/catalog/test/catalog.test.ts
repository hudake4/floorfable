import { afterEach, beforeEach, describe, expect, it } from "vitest";

import { MemoryCache } from "../src/cache.ts";
import { productListSchema, productResponseSchema, sourcesSchema, categoriesSchema } from "../src/contract.ts";
import { assertMigrated, migrate } from "../src/database.ts";
import { LeaseLostError } from "../src/ingest-store.ts";
import type { Lease } from "../src/ingest-store.ts";
import { normalizeProduct } from "../src/normalize.ts";
import { fakeHttp, httpFailure, productPage, source } from "../src/testing.ts";
import type { RawProduct } from "../src/types.ts";
import { createWorld, IMAGE_BASE, listing, raw } from "./harness.ts";
import type { World } from "./harness.ts";

let world: World;
beforeEach(async () => {
  world = await createWorld();
});
afterEach(async () => world.drop());

const ids = async (query = "") => {
  const { status, body } = await world.api()(`/v1/products${query}`);
  expect(status, JSON.stringify(body)).toBe(200);
  return (body.items as { id: string }[]).map((p) => p.id).sort();
};
/** Scrapes and mirrors, so that whatever is complete ends up published. */
const publish = async (...products: RawProduct[]) => {
  const run = await world.scrape(products);
  await world.mirror();
  return run;
};
const many = (count: number) => Array.from({ length: count }, (_, i) => raw(`p${i}`));

describe("migrations", () => {
  it("run once, whoever gets there first", async () => {
    expect(await Promise.all([migrate(world.pool), migrate(world.pool)])).toEqual([[], []]);
    await assertMigrated(world.pool);
    await world.pool.query("DELETE FROM schema_migrations");
    await expect(assertMigrated(world.pool)).rejects.toThrow(/npm run migrate/);
  });
});

describe("the publication gate", () => {
  it("holds back anything incomplete, says why, and never returns it", async () => {
    await publish(
      raw("ok"),
      raw("no-picture", { images: [] }),
      raw("no-words", { description: null, sizeText: '84"W x 36"D x 32"H' }),
      raw("no-kind", { title: "The Aria", productType: "" }),
      raw("no-height", { description: 'Nice. 84"W x 36"D' }),
      raw("no-options", { variants: [] }),
    );
    expect(await ids()).toEqual(["shop:ok"]);
    const reasons = Object.fromEntries(
      await Promise.all(
        ["no-picture", "no-words", "no-kind", "no-height", "no-options"].map(async (id) => [
          id,
          (await world.state(`shop:${id}`))!.reasons,
        ]),
      ),
    );
    expect(reasons).toMatchObject({
      "no-picture": ["missing-image"],
      "no-words": ["missing-description"],
      "no-height": ["missing-height"],
      "no-options": ["missing-options"],
    });
    expect(reasons["no-kind"]).toContain("missing-category");
    for (const id of ["no-picture", "no-words", "no-kind", "no-height", "no-options"]) {
      expect((await world.api()(`/v1/products/shop:${id}`)).status).toBe(404);
    }

    const { body } = await world.api()("/v1/sources");
    expect(sourcesSchema.parse(body).sources[0]!.coverage).toMatchObject({
      published: 1,
      staged: 5,
      stagedBecause: { "missing-height": 1, "missing-description": 1 },
    });
  });

  it("waits for the picture to be stored, not just found", async () => {
    await world.scrape([raw("a")]);
    expect(await ids()).toEqual([]);
    await world.mirror();
    expect(await ids()).toEqual(["shop:a"]);
  });

  it("keeps a product back when its only picture is bad", async () => {
    world.web["https://cdn.test/a.jpg"] = Buffer.from("<html>not a picture</html>");
    await publish(raw("a"));
    expect((await world.state("shop:a"))!.reasons).toEqual(["missing-image"]);
    expect((await world.pool.query("SELECT status, error FROM product_images")).rows[0]).toMatchObject({
      status: "failed",
      error: expect.stringMatching(/isn't a JPEG/),
    });
  });

  it("doesn't mirror pictures from a store whose terms nobody has confirmed", async () => {
    await world.store.syncSources([source()], false);
    await publish(raw("a"));
    expect(world.storage.objects.size).toBe(0);
    expect(await ids()).toEqual([]);
  });

  it("offers only the options that are complete", async () => {
    await publish(
      raw("a", {
        description: "Nice.",
        variants: [
          { externalId: "1", title: '72"W x 36"D x 32"H', price: 1 },
          { externalId: "2", title: "Custom", price: 1 },
        ],
      }),
    );
    const { body } = await world.api()("/v1/products/shop:a");
    expect(body.product.variants.map((v: { id: string }) => v.id)).toEqual(["shop:a:1"]);
  });
});

describe("the contract", () => {
  it("is what the API sends, with our own pictures and the scene's axes", async () => {
    await publish(
      raw("a", {
        variants: [
          { externalId: "v1", title: "Default Title", price: "1000.00", compareAtPrice: "1200", available: true },
        ],
      }),
    );
    const api = world.api();
    const list = productListSchema.parse((await api("/v1/products")).body);
    const { product } = productResponseSchema.parse((await api("/v1/products/shop:a")).body);
    categoriesSchema.parse((await api("/v1/categories")).body);
    expect(list.items[0]).toMatchObject({
      price: { min: 1000, max: 1000, currency: "USD" },
      matchingVariantIds: ["shop:a:v1"],
    });
    expect(product).toMatchObject({ status: "available", category: { slug: "sofa", rooms: ["living"] } });
    expect(product.variants[0]).toMatchObject({
      price: 1000,
      compareAtPrice: 1200,
      dimensions: { widthCm: 213.4, depthCm: 91.4, heightCm: 81.3 },
      sceneSize: { x: 2.134, y: 0.813, z: 0.914 },
    });
    expect(product.images[0]).toMatchObject({ widthPx: 640, heightPx: 480 });
    expect(product.images[0]!.url).toMatch(new RegExp(`^${IMAGE_BASE}/images/`));
    expect(JSON.stringify(product)).not.toContain("cdn.test");
  });
});

describe("filters", () => {
  it("judge size, price and stock on the same option", async () => {
    await publish(
      raw("mixed", {
        description: 'Nice. Depth: 36" Height: 32"',
        variants: [
          { externalId: "small", title: 'Sofa 72"', price: 3900, available: false },
          { externalId: "large", title: 'Sofa 104"', price: 5000, available: true },
        ],
      }),
    );
    expect(await ids("?maxPrice=4000")).toEqual(["shop:mixed"]);
    expect(await ids("?inStock=true")).toEqual(["shop:mixed"]);
    // The only one under 4,000 is sold out, and the only one in stock is too wide.
    expect(await ids("?inStock=true&maxPrice=4000")).toEqual([]);
    expect(await ids("?inStock=true&maxWidth=200")).toEqual([]);
    expect(await ids("?minPrice=4500&maxWidth=200")).toEqual([]);
    const { body } = await world.api()("/v1/products?inStock=true&maxWidth=300");
    expect(body.items[0]).toMatchObject({ matchingVariantIds: ["shop:mixed:large"], price: { min: 5000, max: 5000 } });
  });

  it("find things by category, room, group and other words for them", async () => {
    await publish(
      raw("sofa"),
      raw("island", { title: "Oak Kitchen Island", productType: "", description: 'Handmade. 60"W x 30"D x 36"H' }),
      raw("bed", { title: "Pine Bed", productType: "", description: 'Restful. 63"W x 85"L x 45"H' }),
    );
    expect(await ids("?category=sofa,bed")).toEqual(["shop:bed", "shop:sofa"]);
    expect(await ids("?room=kitchen")).toEqual(["shop:island"]);
    expect(await ids("?group=beds")).toEqual(["shop:bed"]);
    expect(await ids("?group=beds&room=kitchen")).toEqual([]);
    expect(await ids("?q=couch")).toEqual(["shop:sofa"]);
    expect(await ids("?q=restful")).toEqual(["shop:bed"]);
    expect(await ids("?q=beds")).toEqual(["shop:bed"]);
    expect(await ids(`?q=${encodeURIComponent("' OR 1=1 --")}`)).toEqual([]);
  });

  it("sort and page", async () => {
    await publish(
      ...[300, 100, 200].map((price, i) => raw(`p${i}`, { variants: [{ externalId: "v", title: null, price }] })),
    );
    const order = async (query: string) =>
      (await world.api()(`/v1/products?${query}`)).body.items.map((p: { id: string }) => p.id);
    expect(await order("sort=price_asc")).toEqual(["shop:p1", "shop:p2", "shop:p0"]);
    expect(await order("sort=price_desc&limit=1&offset=1")).toEqual(["shop:p2"]);
  });

  it("refuse what they don't understand instead of ignoring it", async () => {
    const api = world.api();
    for (const query of [
      "category=",
      "category=,",
      "hasDimensions=false",
      "category=spaceship",
      "group=constructor",
      "room=attic",
      "limit=0",
      "limit=101",
      "q=",
      "maxWidth=-1",
      "inStock=maybe",
      "inStock=true&inStock=false",
    ]) {
      expect((await api(`/v1/products?${query}`)).status, query).toBe(400);
    }
  });
});

describe("readings that didn't see everything", () => {
  beforeEach(async () => publish(...many(3)));
  const everything = ["shop:p0", "shop:p1", "shop:p2"];

  it("never remove furniture: errors, refusals, truncation and unreadable products", async () => {
    expect(await world.scrape([raw("p0")], { error: httpFailure(403) })).toMatchObject({
      status: "partial",
      archived: 0,
    });
    expect(await ids()).toEqual(everything);
    expect(await world.scrape([], { error: httpFailure(503) })).toMatchObject({ status: "failed", archived: 0 });
    expect(await world.scrape([raw("p0")], { complete: false, reason: "too many" })).toMatchObject({
      status: "partial",
      archived: 0,
      error: expect.stringContaining("too many"),
    });
    expect(await world.scrape([raw("p0"), raw("p1")], { stillListed: ["p2"] })).toMatchObject({
      status: "success",
      archived: 0,
    });
    expect(await ids()).toEqual(everything);
  });

  it("through the real sitemap reader, blocked halfway", async () => {
    const shop = source({ type: "sitemap", imageRightsConfirmed: true });
    const urls = Array.from({ length: 20 }, (_, i) => `https://shop.test/products/s${i}`);
    const page = (i: number) =>
      productPage({ name: `Aria Sofa ${i}`, extra: { width: "200 cm", depth: "90 cm", height: "80 cm" } });
    const web = (blockedFrom: number) =>
      fakeHttp({
        "https://shop.test/sitemap.xml": `<urlset>${urls.map((u) => `<url><loc>${u}</loc></url>`).join("")}</urlset>`,
        ...Object.fromEntries(urls.map((u, i) => [u, i < blockedFrom ? page(i) : { status: 403 }])),
      });
    const read = async (blockedFrom: number) =>
      world
        .worker({ sources: [shop], createHttp: () => web(blockedFrom) })
        .runNext({ sourceId: "shop", evenIfNotDue: true });

    // The three from before are gone from this store, which now lists twenty others.
    expect(await read(20)).toMatchObject({ status: "success", saved: 20, archived: 3 });
    await world.mirror();
    expect(await ids()).toHaveLength(20);
    expect(await read(4)).toMatchObject({ status: "partial", saved: 4, archived: 0 });
    expect(await read(0)).toMatchObject({ status: "failed", archived: 0 });
    expect(await ids()).toHaveLength(20);
  });
});

describe("furniture that leaves the store", () => {
  it("leaves the listings but can still be opened by id, picture and size included", async () => {
    await publish(raw("a"), raw("b"));
    expect(await world.scrape([raw("b")])).toMatchObject({ status: "success", archived: 1 });
    expect(await ids()).toEqual(["shop:b"]);
    const { status, body } = await world.api()("/v1/products/shop:a");
    expect(status).toBe(200);
    expect(productResponseSchema.parse(body).product).toMatchObject({
      status: "delisted",
      variants: [{ inStock: false, discontinued: true, dimensions: { widthCm: 213.4 } }],
    });

    await world.scrape([raw("a"), raw("b")]);
    expect(await ids()).toEqual(["shop:a", "shop:b"]);
  });

  it("keeps an option that was dropped, and a product that lost its size", async () => {
    const sofa = (...sizes: number[]) =>
      raw("a", {
        description: 'Nice. Depth: 36" Height: 32"',
        variants: sizes.map((s) => ({ externalId: `v${s}`, title: `Sofa ${s}"`, price: s })),
      });
    await publish(sofa(72, 88));
    await world.scrape([sofa(88)]);
    const variants = async () =>
      (await world.api()("/v1/products/shop:a")).body.product.variants.map(
        (v: { id: string; discontinued: boolean }) => [v.id, v.discontinued],
      );
    expect(await variants()).toEqual([
      ["shop:a:v88", false],
      ["shop:a:v72", true],
    ]);
    expect((await world.api()("/v1/products")).body.items[0].variants).toHaveLength(1);

    await world.scrape([raw("a", { description: "Nice.", variants: [{ externalId: "v88", title: "Sofa" }] })]);
    expect(await ids()).toEqual([]);
    expect(await variants()).toEqual([
      ["shop:a:v88", true],
      ["shop:a:v72", true],
    ]);
  });

  it("goes when its store is taken off the list, and comes back with it", async () => {
    await publish(raw("a"));
    await world.store.syncSources([], false);
    expect(await ids()).toEqual([]);
    expect((await world.api()("/v1/products/shop:a")).body.product.status).toBe("delisted");
    await world.store.syncSources([source({ imageRightsConfirmed: true })], false);
    await world.scrape([raw("a")]);
    expect(await ids()).toEqual(["shop:a"]);
  });

  it("isn't believed at once when half the shop vanishes, but is in the end", async () => {
    await publish(...many(30));
    const few = many(5);
    expect(await world.scrape(few)).toMatchObject({ status: "partial", archived: 0 });
    expect(await world.scrape(few)).toMatchObject({ status: "partial", archived: 0 });
    expect(await ids("?limit=100")).toHaveLength(30);
    expect(await world.scrape(few)).toMatchObject({ status: "success", archived: 25 });
    expect(await ids()).toHaveLength(5);
  });
});

describe("freshness", () => {
  it("reaches every copy of the API within the time limit, without telling them", async () => {
    let now = Date.now();
    const clock = () => now;
    const copy = () => world.api({ cache: new MemoryCache(500, clock), cacheTtlMs: 120_000, now: clock });
    const [one, two] = [copy(), copy()];
    const count = async (api: typeof one, query = "") => (await api(`/v1/products${query}`)).body.total;
    expect([await count(one), await count(two)]).toEqual([0, 0]);
    await publish(raw("a"));
    now += 60_000;
    expect(await count(one)).toBe(0);
    // However the question is put, it is the same question.
    expect(await count(one, "?offset=0&limit=24")).toBe(0);
    now += 60_001;
    expect([await count(one), await count(two)]).toEqual([1, 1]);
  });

  it("tells callers how old an answer is and when nothing changed", async () => {
    let now = Date.now();
    const api = world.api({ cache: new MemoryCache(500, () => now), cacheTtlMs: 120_000, now: () => now });
    await publish(raw("a"));
    const first = await api("/v1/products");
    now += 30_000;
    const again = await api("/v1/products", { headers: { "if-none-match": first.headers.get("etag")! } });
    expect(again.status).toBe(304);
    expect(again.headers.get("age")).toBe("30");
    expect(again.headers.get("cache-control")).toBe("private, max-age=120, stale-while-revalidate=300");
  });

  it("asks the database once for a product, found or not", async () => {
    await publish(raw("a"));
    let asked = 0;
    const store = { get: async (id: string) => (asked++, world.read.get(id)) } as unknown as typeof world.read;
    const api = world.api({ store, cache: new MemoryCache(), cacheTtlMs: 120_000 });
    await Promise.all([api("/v1/products/shop:a"), api("/v1/products/shop:a")]);
    await api("/v1/products/shop:a");
    expect(asked).toBe(1);
    expect((await api("/v1/products/shop:none")).status).toBe(404);
    expect(asked).toBe(2);
  });

  it("only moves a product's updatedAt when something a visitor could see changed", async () => {
    await publish(raw("a"));
    const at = async () => (await world.api()("/v1/products/shop:a")).body.product.updatedAt;
    const before = await at();
    await world.scrape([raw("a")]);
    expect(await at()).toBe(before);
    await world.scrape([raw("a", { title: "Thatcher Sofa II" })]);
    expect(await at()).not.toBe(before);
  });
});

describe("leases", () => {
  const claim = async (owner: string, ms = 60_000) => world.store.claim(owner, ms, { evenIfNotDue: true });
  const record = (id: string) => {
    const result = normalizeProduct(raw(id), source());
    if ("skipped" in result) {
      throw new Error(result.skipped);
    }
    return result.product;
  };
  const expire = async () => world.pool.query("UPDATE sources SET lease_expires_at = now() - interval '1 second'");

  it("give a store to one worker, however many ask", async () => {
    const claims = await Promise.all(Array.from({ length: 8 }, async (_, i) => claim(`w${i}`)));
    expect(claims.filter(Boolean)).toHaveLength(1);
  });

  it("let a restarted worker leave a live run alone, and pick up a dead one", async () => {
    const first = (await claim("a"))!;
    await world.store.syncSources([source({ imageRightsConfirmed: true })], false);
    expect(await claim("b")).toBeNull();
    expect((await world.pool.query("SELECT status FROM scrape_runs")).rows).toEqual([{ status: "running" }]);

    await expire();
    const second = (await claim("b"))!;
    expect(second.runId).not.toBe(first.runId);
    expect((await world.pool.query("SELECT status FROM scrape_runs ORDER BY id")).rows).toEqual([
      { status: "failed" },
      { status: "running" },
    ]);
  });

  it("stop a worker that lost its store from writing anything", async () => {
    const old = (await claim("a"))!;
    await expire();
    const current = (await claim("b"))!;
    const counts = { seen: 0, saved: 0, skipped: 0, archived: 0, sized: 0 };
    const attempts: ((lease: Lease) => Promise<unknown>)[] = [
      async (l) => world.store.saveProducts(l, [record("x")]),
      async (l) => world.store.markListed(l, ["x"]),
      async (l) => world.store.archiveUnseen(l, { minimum: 1, share: 0.5 }),
      async (l) => world.store.finish(l, "success", null, counts, { refreshMs: 1, retryMs: 1 }),
    ];
    for (const attempt of attempts) {
      await expect(attempt(old)).rejects.toBeInstanceOf(LeaseLostError);
    }
    expect(await world.store.renew(old, 60_000)).toBe(false);
    expect(await world.store.renew(current, 60_000)).toBe(true);
    await world.store.saveProducts(current, [record("x")]);
    expect(await world.state("shop:x")).toBeDefined();
  });

  it("are renewed while a long reading is under way", async () => {
    const slow = {
      async *shopify() {
        yield raw("a");
        await new Promise((resolve) => setTimeout(resolve, 900));
        return { complete: true, stillListed: [] };
      },
    };
    expect(await world.worker({ adapters: slow, leaseMs: 400 }).runNext()).toMatchObject({ status: "success" });
  });

  it("run out by themselves when a run dies on a database error, so no store is stuck", async () => {
    await world.pool.query("ALTER TABLE products ADD CONSTRAINT broken CHECK (external_id <> 'bad')");
    await expect(world.scrape([raw("bad")])).rejects.toThrow(/broken/);
    await expire();
    expect(await world.scrape([raw("good")])).toMatchObject({ status: "success" });
  });
});

describe("the schedule", () => {
  const nextInMinutes = async () =>
    Math.round(
      Number(
        (await world.pool.query("SELECT extract(epoch FROM next_run_at - now()) / 60 AS m FROM sources")).rows[0].m,
      ),
    );

  it("waits its turn after a good run, and longer each time after bad ones", async () => {
    await world.scrape([raw("a")]);
    expect(await nextInMinutes()).toBe(360);
    expect(await world.worker().runNext()).toBeNull();
    const waits = [];
    for (let i = 0; i < 6; i++) {
      await world.scrape([], { error: httpFailure(500) });
      waits.push(await nextInMinutes());
    }
    expect(waits).toEqual([30, 60, 120, 240, 360, 360]);
  });

  it("reads a store early when the API was asked to", async () => {
    await world.scrape([raw("a")]);
    expect(await world.api()("/v1/refresh", { method: "POST", body: '{"source":"shop"}' })).toMatchObject({
      status: 202,
      body: { queued: ["shop"] },
    });
    expect(await world.worker({ adapters: listing([raw("a")]) }).runNext()).toMatchObject({ status: "success" });
    expect(await world.worker().runNext()).toBeNull();
    expect((await world.api()("/v1/refresh", { method: "POST", body: '{"source":"nope"}' })).status).toBe(404);
  });

  it("doesn't let a slow store hold up the others", async () => {
    const shops = ["slow", "quick-1", "quick-2"].map((id) => source({ id }));
    await world.store.syncSources(shops, false);
    const stop = new AbortController();
    const finished: string[] = [];
    let release = () => {};
    const gate = new Promise<void>((resolve) => (release = resolve));
    const adapters = {
      async *shopify({ source: s }: { source: { id: string } }) {
        yield raw(s.id);
        if (s.id === "slow") await gate;
        finished.push(s.id);
        if (finished.length === 2) release();
        return { complete: true, stillListed: [] };
      },
    };
    const running = world.worker({ sources: shops, adapters, concurrency: 2, signal: stop.signal }).run();
    while (finished.length < 3) {
      await new Promise((resolve) => setTimeout(resolve, 10));
    }
    stop.abort();
    await running;
    expect(finished.at(-1)).toBe("slow");
  });
});

describe("sizes from product pages", () => {
  const shop = source({ imageRightsConfirmed: true, detailPages: true });
  const bare = raw("a", { description: "So comfy." });
  const read = async (page: string | { status: number }, products = [bare]) => {
    const http = fakeHttp(Object.fromEntries(products.map((p) => [p.url, page])));
    return world
      .worker({ sources: [shop], adapters: listing(products), createHttp: () => http })
      .runNext({ sourceId: "shop", evenIfNotDue: true })
      .then((run) => ({ run, http }));
  };
  const page = (text: string) => productPage({ text: `<div class="product-dimensions">${text}</div>` });
  const width = async () => (await world.pool.query("SELECT width_cm FROM product_variants")).rows[0].width_cm;

  it("fill in what the listing lacks, survive the next listing, and aren't asked for again", async () => {
    expect((await read(page('84"W x 36"D x 32"H'))).run).toMatchObject({ sized: 1 });
    await world.mirror();
    expect(await ids()).toEqual(["shop:a"]);
    const { http } = await read(page('90"W x 36"D x 32"H'));
    expect(http.requests).toEqual([]);
    expect(await width()).toBe(213.4);
    expect(await ids()).toEqual(["shop:a"]);
  });

  it("are looked for again when only the height is missing", async () => {
    const { http } = await read(page('Height: 32"'), [raw("a", { description: 'Nice. 84"W x 36"D' })]);
    expect(http.requests).toHaveLength(1);
    expect((await world.pool.query("SELECT height_cm FROM product_variants")).rows[0].height_cm).toBe(81.3);
  });

  it("are read again, and corrected or withdrawn, when the reader improves", async () => {
    await read(page('84"W x 36"D x 32"H'));
    await world.mirror();
    const outdate = async () =>
      world.pool.query(
        "WITH v AS (UPDATE product_variants SET width_cm = 254, parser_version = 1) UPDATE products SET detail_parser_version = 1",
      );
    await outdate();
    await read(page('84"W x 36"D x 32"H'));
    expect(await width()).toBe(213.4);
    await outdate();
    await read(page("Lovely."));
    expect(await width()).toBeNull();
    expect((await world.state("shop:a"))!.state).toBe("staged");
  });

  it("stop being asked for once the store refuses, and are tried again next time", async () => {
    const products = Array.from({ length: 30 }, (_, i) => raw(`p${i}`, { description: "So comfy." }));
    expect((await read({ status: 403 }, products)).http.requests).toHaveLength(5);
    expect(
      (await world.pool.query("SELECT count(*)::int AS n FROM products WHERE detail_checked_at IS NOT NULL")).rows[0].n,
    ).toBe(0);
  });
});

describe("access and health", () => {
  it("needs the token when there is one, and turns browsers away", async () => {
    const api = world.api({ token: "secret" });
    expect((await api("/v1/products")).status).toBe(401);
    expect((await api("/v1/products", { headers: { authorization: "Bearer wrong" } })).status).toBe(401);
    expect((await api("/v1/products", { headers: { authorization: "Bearer secret" } })).status).toBe(200);
    expect(
      (await world.api({ loopbackOnly: true })("/v1/products", { headers: { "sec-fetch-site": "cross-site" } })).status,
    ).toBe(403);
    expect((await world.api({ loopbackOnly: true })("/v1/products", { headers: { host: "evil.test" } })).status).toBe(
      403,
    );
  });

  it("tells alive, ready and fresh apart", async () => {
    const api = world.api();
    expect((await api("/health/live")).status).toBe(200);
    expect((await api("/health/ready")).status).toBe(200);
    expect(await api("/health/ingestion")).toMatchObject({ status: 503, body: { ok: false, stale: ["shop"] } });
    await world.scrape([raw("a")]);
    expect((await api("/health/ingestion")).status).toBe(200);
    expect((await world.api({ now: () => Date.now() + 2 * 86_400_000 })("/health/ingestion")).status).toBe(503);

    const broken = {
      ping: async () => {
        throw new Error("down");
      },
    } as unknown as typeof world.read;
    expect((await world.api({ store: broken })("/health/ready")).status).toBe(503);
    expect((await world.api({ store: broken })("/health/live")).status).toBe(200);
  });
});
