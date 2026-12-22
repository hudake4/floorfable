import { afterEach, beforeEach, expect, it } from "vitest";

import type { RunResult } from "../src/scrape/types.ts";
import type { RawProduct } from "../src/types.ts";
import { fakeHttp, httpFailure } from "./support/fake-http.ts";
import type { FakeHttp, Reply } from "./support/fake-http.ts";
import { makeMany, makeRaw, makeSource, productPage, sitemapOf } from "./support/make.ts";
import { createWorld } from "./support/world.ts";
import type { World } from "./support/world.ts";

const EVERYTHING = ["shop:p0", "shop:p1", "shop:p2"];

let world: World;

beforeEach(async () => {
  world = await createWorld();
});

afterEach(async () => {
  await world.drop();
});

function sofaPage(index: number): string {
  const extra = { width: "200 cm", depth: "90 cm", height: "80 cm" };
  return productPage({ name: `Aria Sofa ${index}`, extra });
}

function blockedFrom(limit: number): FakeHttp {
  const urls = Array.from({ length: 20 }, (_, index) => `https://shop.test/products/s${index}`);
  const pages = urls.map((url, index): [string, Reply] => [url, index < limit ? sofaPage(index) : { status: 403 }]);
  return fakeHttp({ "https://shop.test/sitemap.xml": sitemapOf(urls), ...Object.fromEntries(pages) });
}

async function readSitemapShop(limit: number): Promise<RunResult> {
  const shop = makeSource({ type: "sitemap", imageRightsConfirmed: true });
  return world.readShop({ sources: [shop], createHttp: () => blockedFrom(limit) });
}

function sofaIn(...sizes: readonly number[]): RawProduct {
  return makeRaw("a", {
    description: 'Nice. Depth: 36" Height: 32"',
    variants: sizes.map((size) => ({ externalId: `v${size}`, title: `Sofa ${size}"`, price: size })),
  });
}

async function optionsOfA(): Promise<[string, boolean][]> {
  const { variants } = await world.product("shop:a");
  return variants.map(({ id, discontinued }) => [id, discontinued]);
}

it("never removes furniture after errors, refusals, truncation or unreadable products", async () => {
  await world.publish(...makeMany(3));
  const some = [makeRaw("p0")];
  expect(await world.scrape(some, { error: httpFailure(403) })).toMatchObject({ status: "partial", archived: 0 });
  expect(await world.ids()).toEqual(EVERYTHING);
  expect(await world.scrape([], { error: httpFailure(503) })).toMatchObject({ status: "failed", archived: 0 });
  expect(await world.scrape(some, { complete: false, reason: "too many" })).toMatchObject({
    status: "partial",
    archived: 0,
    error: "Not everything was read, so nothing was removed: too many",
  });
  const unreadable = await world.scrape([makeRaw("p0"), makeRaw("p1")], { stillListed: ["p2"] });
  expect(unreadable).toMatchObject({ status: "success", archived: 0 });
  expect(await world.ids()).toEqual(EVERYTHING);
});

it("never removes furniture when the real sitemap reader is blocked halfway", async () => {
  await world.publish(...makeMany(3));
  expect(await readSitemapShop(20)).toMatchObject({ status: "success", saved: 20, archived: 3 });
  await world.mirror();
  expect(await world.ids()).toHaveLength(20);
  expect(await readSitemapShop(4)).toMatchObject({ status: "partial", saved: 4, archived: 0 });
  expect(await readSitemapShop(0)).toMatchObject({ status: "failed", archived: 0 });
  expect(await world.ids()).toHaveLength(20);
});

it("takes sold-out furniture off the listings but still opens it by id, picture and size included", async () => {
  await world.publish(makeRaw("a"), makeRaw("b"));
  expect(await world.scrape([makeRaw("b")])).toMatchObject({ status: "success", archived: 1 });
  expect(await world.ids()).toEqual(["shop:b"]);
  expect(await world.product("shop:a")).toMatchObject({
    status: "delisted",
    variants: [{ inStock: false, discontinued: true, dimensions: { widthCm: 213.4 } }],
  });
  await world.scrape([makeRaw("a"), makeRaw("b")]);
  expect(await world.ids()).toEqual(["shop:a", "shop:b"]);
});

it("keeps an option that was dropped, and a product that lost its size", async () => {
  await world.publish(sofaIn(72, 88));
  await world.scrape([sofaIn(88)]);
  expect(await optionsOfA()).toEqual([
    ["shop:a:v88", false],
    ["shop:a:v72", true],
  ]);
  const { items } = await world.search();
  expect(items.map(({ variants }) => variants.length)).toEqual([1]);

  const sizeless = makeRaw("a", { description: "Nice.", variants: [{ externalId: "v88", title: "Sofa" }] });
  await world.scrape([sizeless]);
  expect(await world.ids()).toEqual([]);
  expect(await optionsOfA()).toEqual([
    ["shop:a:v88", true],
    ["shop:a:v72", true],
  ]);
});

it("drops furniture when its store is taken off the list, and brings it back with it", async () => {
  await world.publish(makeRaw("a"));
  await world.store.syncSources([], false);
  expect(await world.ids()).toEqual([]);
  expect(await world.product("shop:a")).toMatchObject({ status: "delisted" });
  await world.store.syncSources([makeSource({ imageRightsConfirmed: true })], false);
  await world.scrape([makeRaw("a")]);
  expect(await world.ids()).toEqual(["shop:a"]);
});

it("doesn't believe at once that half the shop vanished, but does in the end", async () => {
  await world.publish(...makeMany(30));
  const few = makeMany(5);
  expect(await world.scrape(few)).toMatchObject({ status: "partial", archived: 0 });
  expect(await world.scrape(few)).toMatchObject({ status: "partial", archived: 0 });
  expect(await world.ids("?limit=100")).toHaveLength(30);
  expect(await world.scrape(few)).toMatchObject({ status: "success", archived: 25 });
  expect(await world.ids()).toHaveLength(5);
});
