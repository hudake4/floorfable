import { afterEach, beforeEach, expect, it } from "vitest";

import type { AdapterContext, ScanReport } from "../src/adapters/types.ts";
import { inTurn } from "../src/in-turn.ts";
import { itemAt } from "../src/item-at.ts";
import type { RawProduct } from "../src/types.ts";
import { httpFailure } from "./support/fake-http.ts";
import { listing } from "./support/listing.ts";
import { makeRaw, makeSource } from "./support/make.ts";
import { createWorld } from "./support/world.ts";
import type { World } from "./support/world.ts";

let world: World;

beforeEach(async () => {
  world = await createWorld();
});

afterEach(async () => {
  await world.drop();
});

async function minutesUntilNext(): Promise<number> {
  const { rows } = await world.pool.query<{ minutes: number }>(
    "SELECT round(extract(epoch FROM next_run_at - now()) / 60)::int AS minutes FROM sources",
  );
  return itemAt(rows, 0).minutes;
}

it("waits its turn after a good run, and longer each time after bad ones", async () => {
  await world.scrape([makeRaw("a")]);
  expect(await minutesUntilNext()).toBe(360);
  expect(await world.worker().runNext()).toBeNull();
  const waits = await inTurn(Array.from({ length: 6 }), async () => {
    await world.scrape([], { error: httpFailure(500) });
    return minutesUntilNext();
  });
  expect(waits).toEqual([30, 60, 120, 240, 360, 360]);
});

it("reads a store early when the API was asked to", async () => {
  await world.scrape([makeRaw("a")]);
  const ask = world.api();
  const accepted = await ask("/v1/refresh", { method: "POST", body: '{"source":"shop"}' });
  expect(accepted).toMatchObject({ status: 202, body: { queued: ["shop"] } });
  const worker = world.worker({ adapters: listing([makeRaw("a")]) });
  expect(await worker.runNext()).toMatchObject({ status: "success" });
  expect(await worker.runNext()).toBeNull();
  const unknown = await ask("/v1/refresh", { method: "POST", body: '{"source":"nope"}' });
  expect(unknown.status).toBe(404);
});

it("doesn't let a slow store hold up the others", async () => {
  const shops = ["slow", "quick-1", "quick-2"].map((id) => makeSource({ id }));
  await world.store.syncSources(shops, false);
  const stop = new AbortController();
  const quickOnesDone = Promise.withResolvers<null>();
  const finished: string[] = [];

  async function* shopify({ source }: AdapterContext): AsyncGenerator<RawProduct, ScanReport> {
    yield makeRaw(source.id);
    if (source.id === "slow") {
      await quickOnesDone.promise;
      stop.abort();
    }
    finished.push(source.id);
    if (finished.length === 2) {
      quickOnesDone.resolve(null);
    }
    return { complete: true, stillListed: [] };
  }

  await world.worker({ sources: shops, adapters: { shopify }, concurrency: 2, signal: stop.signal }).run();
  expect(finished).toHaveLength(3);
  expect(finished.at(-1)).toBe("slow");
});
