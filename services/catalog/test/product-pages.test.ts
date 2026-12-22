import { afterEach, beforeEach, expect, it } from "vitest";

import { itemAt } from "../src/item-at.ts";
import type { RunResult } from "../src/scrape/types.ts";
import type { RawProduct } from "../src/types.ts";
import { fakeHttp } from "./support/fake-http.ts";
import type { Reply } from "./support/fake-http.ts";
import { listing } from "./support/listing.ts";
import { makeMany, makeRaw, makeSource, productPage } from "./support/make.ts";
import { createWorld } from "./support/world.ts";
import type { World } from "./support/world.ts";

const SHOP = makeSource({ imageRightsConfirmed: true, detailPages: true });
const BARE = makeRaw("a", { description: "So comfy." });

let world: World;

beforeEach(async () => {
  world = await createWorld();
});

afterEach(async () => {
  await world.drop();
});

function pageSaying(text: string): string {
  return productPage({ text: `<div class="product-dimensions">${text}</div>` });
}

async function read(page: Reply, products: readonly RawProduct[] = [BARE]): Promise<[RunResult, string[]]> {
  const http = fakeHttp(Object.fromEntries(products.map(({ url }) => [url, page])));
  const run = await world.readShop({ sources: [SHOP], adapters: listing(products), createHttp: () => http });
  return [run, http.requests];
}

async function sizeStored(): Promise<{ width: number | null; height: number | null }> {
  const { rows } = await world.pool.query<{ width: number | null; height: number | null }>(
    "SELECT width_cm AS width, height_cm AS height FROM product_variants",
  );
  return itemAt(rows, 0);
}

async function pretendReaderWasOlder(): Promise<void> {
  await world.pool.query(
    "WITH v AS (UPDATE product_variants SET width_cm = 254, parser_version = 1) UPDATE products SET detail_parser_version = 1",
  );
}

it("fills in what the listing lacks, once, and keeps it through the next listing", async () => {
  const [run] = await read(pageSaying('84"W x 36"D x 32"H'));
  expect(run).toMatchObject({ sized: 1 });
  await world.mirror();
  expect(await world.ids()).toEqual(["shop:a"]);
  const [, requests] = await read(pageSaying('90"W x 36"D x 32"H'));
  expect(requests).toEqual([]);
  expect(await sizeStored()).toMatchObject({ width: 213.4 });
  expect(await world.ids()).toEqual(["shop:a"]);
});

it("looks again when only the height is missing", async () => {
  const flat = makeRaw("a", { description: 'Nice. 84"W x 36"D' });
  const [, requests] = await read(pageSaying('Height: 32"'), [flat]);
  expect(requests).toHaveLength(1);
  expect(await sizeStored()).toMatchObject({ height: 81.3 });
});

it("reads pages again, and corrects or withdraws sizes, when the reader improves", async () => {
  await read(pageSaying('84"W x 36"D x 32"H'));
  await world.mirror();
  await pretendReaderWasOlder();
  await read(pageSaying('84"W x 36"D x 32"H'));
  expect(await sizeStored()).toMatchObject({ width: 213.4 });
  await pretendReaderWasOlder();
  await read(pageSaying("Lovely."));
  expect(await sizeStored()).toMatchObject({ width: null });
  expect(await world.standing("shop:a")).toMatchObject({ state: "staged" });
});

it("stops asking once the store refuses, and tries again next time", async () => {
  const [, requests] = await read({ status: 403 }, makeMany(30, { description: "So comfy." }));
  expect(requests).toHaveLength(5);
  const { rowCount } = await world.pool.query("SELECT 1 FROM products WHERE detail_checked_at IS NOT NULL");
  expect(rowCount).toBe(0);
});
