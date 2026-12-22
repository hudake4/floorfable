import { afterEach, beforeEach, expect, it } from "vitest";

import { categoriesSchema } from "../src/contract.ts";
import { inTurn } from "../src/in-turn.ts";
import { IMAGE_BASE } from "./support/ask.ts";
import { makeRaw } from "./support/make.ts";
import { createWorld } from "./support/world.ts";
import type { World } from "./support/world.ts";

const MISUNDERSTOOD = [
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
];

let world: World;

beforeEach(async () => {
  world = await createWorld();
});

afterEach(async () => {
  await world.drop();
});

async function inOrder(query: string): Promise<string[]> {
  const { items } = await world.search(`?${query}`);
  return items.map(({ id }) => id);
}

it("keeps the contract, with our own pictures and the scene's axes", async () => {
  const variant = { externalId: "v1", title: "Default Title", price: "1000.00", compareAtPrice: "1200" };
  await world.publish(makeRaw("a", { variants: [{ ...variant, available: true }] }));
  const { items } = await world.search();
  expect(items).toMatchObject([
    { price: { min: 1000, max: 1000, currency: "USD" }, matchingVariantIds: ["shop:a:v1"] },
  ]);
  const product = await world.product("shop:a");
  expect(product).toMatchObject({
    status: "available",
    category: { slug: "sofa", rooms: ["living"] },
    images: [{ widthPx: 640, heightPx: 480 }],
    variants: [
      {
        price: 1000,
        compareAtPrice: 1200,
        dimensions: { widthCm: 213.4, depthCm: 91.4, heightCm: 81.3 },
        sceneSize: { x: 2.134, y: 0.813, z: 0.914 },
      },
    ],
  });
  expect(product.images.every(({ url }) => url.startsWith(`${IMAGE_BASE}/images/`))).toBe(true);
  expect(JSON.stringify(product)).not.toContain("cdn.test");
});

it("counts the products in each category and group", async () => {
  await world.publish(makeRaw("a"));
  const { body } = await world.api()("/v1/categories");
  const { categories, groups } = categoriesSchema.parse(body);
  expect(categories.filter(({ count }) => count > 0)).toMatchObject([{ slug: "sofa", count: 1 }]);
  expect(groups.filter(({ count }) => count > 0)).toMatchObject([{ slug: "seating", count: 1 }]);
});

it("judges size, price and stock on the same option", async () => {
  const variants = [
    { externalId: "small", title: 'Sofa 72"', price: 3900, available: false },
    { externalId: "large", title: 'Sofa 104"', price: 5000, available: true },
  ];
  await world.publish(makeRaw("mixed", { description: 'Nice. Depth: 36" Height: 32"', variants }));
  expect(await world.ids("?maxPrice=4000")).toEqual(["shop:mixed"]);
  expect(await world.ids("?inStock=true")).toEqual(["shop:mixed"]);
  expect(await world.ids("?inStock=true&maxPrice=4000")).toEqual([]);
  expect(await world.ids("?inStock=true&maxWidth=200")).toEqual([]);
  expect(await world.ids("?minPrice=4500&maxWidth=200")).toEqual([]);
  const { items } = await world.search("?inStock=true&maxWidth=300");
  expect(items).toMatchObject([{ matchingVariantIds: ["shop:mixed:large"], price: { min: 5000, max: 5000 } }]);
});

it("finds things by category, room, group and other words for them", async () => {
  await world.publish(
    makeRaw("sofa"),
    makeRaw("island", { title: "Oak Kitchen Island", productType: "", description: 'Handmade. 60"W x 30"D x 36"H' }),
    makeRaw("bed", { title: "Pine Bed", productType: "", description: 'Restful. 63"W x 85"L x 45"H' }),
  );
  expect(await world.ids("?category=sofa,bed")).toEqual(["shop:bed", "shop:sofa"]);
  expect(await world.ids("?room=kitchen")).toEqual(["shop:island"]);
  expect(await world.ids("?group=beds")).toEqual(["shop:bed"]);
  expect(await world.ids("?group=beds&room=kitchen")).toEqual([]);
  expect(await world.ids("?q=couch")).toEqual(["shop:sofa"]);
  expect(await world.ids("?q=restful")).toEqual(["shop:bed"]);
  expect(await world.ids("?q=beds")).toEqual(["shop:bed"]);
  expect(await world.ids(`?q=${encodeURIComponent("' OR 1=1 --")}`)).toEqual([]);
});

it("sorts and pages", async () => {
  const priced = [300, 100, 200].map((price, index) =>
    makeRaw(`p${index}`, { variants: [{ externalId: "v", title: null, price }] }),
  );
  await world.publish(...priced);
  expect(await inOrder("sort=price_asc")).toEqual(["shop:p1", "shop:p2", "shop:p0"]);
  expect(await inOrder("sort=price_desc&limit=1&offset=1")).toEqual(["shop:p2"]);
});

it("refuses what it doesn't understand instead of ignoring it", async () => {
  const ask = world.api();
  const answers = await inTurn(MISUNDERSTOOD, async (query) => {
    const { status } = await ask(`/v1/products?${query}`);
    return `${query} ${status}`;
  });
  expect(answers).toEqual(MISUNDERSTOOD.map((query) => `${query} 400`));
});
