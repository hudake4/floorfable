import { afterEach, beforeEach, expect, it } from "vitest";

import { sourcesSchema } from "../src/contract.ts";
import { inTurn } from "../src/in-turn.ts";
import { itemAt } from "../src/item-at.ts";
import { assertMigrated, migrate } from "../src/migrate.ts";
import { makeRaw, makeSource } from "./support/make.ts";
import { createWorld } from "./support/world.ts";
import type { World } from "./support/world.ts";

const INCOMPLETE = ["no-picture", "no-words", "no-kind", "no-height", "no-options"];

let world: World;

beforeEach(async () => {
  world = await createWorld();
});

afterEach(async () => {
  await world.drop();
});

async function publishMixture(): Promise<void> {
  await world.publish(
    makeRaw("ok"),
    makeRaw("no-picture", { images: [] }),
    makeRaw("no-words", { description: null, sizeText: '84"W x 36"D x 32"H' }),
    makeRaw("no-kind", { title: "The Aria", productType: "" }),
    makeRaw("no-height", { description: 'Nice. 84"W x 36"D' }),
    makeRaw("no-options", { variants: [] }),
  );
}

async function reasonsFor(id: string): Promise<string[]> {
  const standing = await world.standing(`shop:${id}`);
  return standing?.reasons ?? [];
}

it("runs migrations once, whoever gets there first", async () => {
  expect(await Promise.all([migrate(world.pool), migrate(world.pool)])).toEqual([[], []]);
  await assertMigrated(world.pool);
  await world.pool.query("DELETE FROM schema_migrations");
  await expect(assertMigrated(world.pool)).rejects.toThrow(/npm run migrate/u);
});

it("holds back anything incomplete and says why", async () => {
  await publishMixture();
  expect(await world.ids()).toEqual(["shop:ok"]);
  expect(await reasonsFor("no-picture")).toEqual(["missing-image"]);
  expect(await reasonsFor("no-words")).toEqual(["missing-description"]);
  expect(await reasonsFor("no-height")).toEqual(["missing-height"]);
  expect(await reasonsFor("no-options")).toEqual(["missing-options"]);
  expect(await reasonsFor("no-kind")).toContain("missing-category");
});

it("never returns what it holds back, but counts it", async () => {
  await publishMixture();
  const ask = world.api();
  const answers = await inTurn(INCOMPLETE, async (id) => ask(`/v1/products/shop:${id}`));
  expect(answers.map(({ status }) => status)).toEqual(INCOMPLETE.map(() => 404));

  const { body } = await ask("/v1/sources");
  expect(itemAt(sourcesSchema.parse(body).sources, 0).coverage).toMatchObject({
    published: 1,
    staged: 5,
    stagedBecause: { "missing-height": 1, "missing-description": 1 },
  });
});

it("waits for the picture to be stored, not just found", async () => {
  await world.scrape([makeRaw("a")]);
  expect(await world.ids()).toEqual([]);
  await world.mirror();
  expect(await world.ids()).toEqual(["shop:a"]);
});

it("keeps a product back when its only picture is bad", async () => {
  world.pictures.set("https://cdn.test/a.jpg", Buffer.from("<html>not a picture</html>"));
  await world.publish(makeRaw("a"));
  expect(await reasonsFor("a")).toEqual(["missing-image"]);
  const { rows } = await world.pool.query("SELECT status, error FROM product_images");
  expect(rows).toEqual([{ status: "failed", error: "The file isn't a JPEG, PNG, WebP or AVIF picture" }]);
});

it("doesn't mirror pictures from a store whose terms nobody has confirmed", async () => {
  await world.store.syncSources([makeSource()], false);
  await world.publish(makeRaw("a"));
  expect(world.storage.objects.size).toBe(0);
  expect(await world.ids()).toEqual([]);
});

it("offers only the options that are complete", async () => {
  const variants = [
    { externalId: "1", title: '72"W x 36"D x 32"H', price: 1 },
    { externalId: "2", title: "Custom", price: 1 },
  ];
  await world.publish(makeRaw("a", { description: "Nice.", variants }));
  const product = await world.product("shop:a");
  expect(product.variants.map(({ id }) => id)).toEqual(["shop:a:1"]);
});
