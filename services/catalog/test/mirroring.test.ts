import { afterEach, beforeEach, expect, it } from "vitest";

import { makeMany, makeRaw } from "./support/make.ts";
import { createWorld } from "./support/world.ts";
import type { World } from "./support/world.ts";

let world: World;

beforeEach(async () => {
  world = await createWorld();
});

afterEach(async () => {
  await world.drop();
});

async function makeWaitingPicturesDue(): Promise<void> {
  await world.pool.query("UPDATE product_images SET next_attempt_at = now() WHERE status = 'pending'");
}

it("stores the same picture once, and tries again after a passing failure", async () => {
  await world.scrape([makeRaw("a"), makeRaw("b"), makeRaw("c")]);
  world.pictures.set("https://cdn.test/c.jpg", new Error("reset"));
  await world.mirror();
  expect(world.storage.objects.size).toBe(2);
  expect(await world.standing("shop:c")).toMatchObject({ state: "staged" });

  world.pictures.clear();
  await makeWaitingPicturesDue();
  await world.mirror();
  expect(await world.standing("shop:c")).toMatchObject({ state: "published" });
});

it("gives a picture back when it was stopped, instead of counting a failure", async () => {
  await world.scrape([makeRaw("a")]);
  world.pictures.set("https://cdn.test/a.jpg", new Error("aborted"));
  expect(await world.mirrorBatch({ signal: AbortSignal.abort() })).toEqual({ claimed: 1, stored: 0 });
  const { rows } = await world.pool.query("SELECT status, attempts FROM product_images");
  expect(rows).toEqual([{ status: "pending", attempts: 0 }]);
});

it("never hands one picture to two workers", async () => {
  await world.scrape(makeMany(12));
  const batches = await Promise.all([1, 2, 3, 4].map(async () => world.mirrorBatch({}, 6)));
  const { rows } = await world.pool.query("SELECT DISTINCT attempts, status FROM product_images");
  expect(rows).toEqual([{ attempts: 1, status: "stored" }]);
  expect(batches.map(({ claimed }) => claimed).toSorted((first, second) => first - second)).toEqual([0, 0, 6, 6]);
});
