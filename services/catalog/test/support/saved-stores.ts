import { readdir, readFile } from "node:fs/promises";

import { z } from "zod";

import { shopify } from "../../src/adapters/shopify.ts";
import { itemAt } from "../../src/item-at.ts";
import { normalizeProduct } from "../../src/products/normalize.ts";
import { sizesFromPage } from "../../src/scrape/sizes-from-page.ts";
import type { Dimensions } from "../../src/size.ts";
import { loadSources } from "../../src/sources.ts";
import type { Source } from "../../src/sources.ts";
import type { ProductRecord } from "../../src/types.ts";
import { fakeHttp } from "./fake-http.ts";
import { recordingLog } from "./logs.ts";
import { readAll } from "./read-all.ts";

export type Sides = [width: number | null, depth: number | null, height: number | null];
export type SizedOption = { title: string | null; sides: Sides };

const FOLDER = new URL("../fixtures/", import.meta.url);
const PAGE_ENDING = ".page.json";
const pageSchema = z.object({ html: z.string() });

export async function listSources(): Promise<Source[]> {
  return loadSources(new URL("../../sources.json", import.meta.url));
}

export async function savedPages(store: string): Promise<string[]> {
  const names = await readdir(FOLDER);
  return names
    .filter((name) => name.startsWith(`${store}.`) && name.endsWith(PAGE_ENDING))
    .map((name) => name.slice(store.length + 1, -PAGE_ENDING.length));
}

export async function savedListing(store: string): Promise<ProductRecord[]> {
  const source = await findSource(store);
  const list = await readFile(new URL(`${store}.products.json`, FOLDER), "utf8");
  const http = fakeHttp({ [`${new URL(source.baseUrl).origin}/products.json?limit=250&page=1`]: list });
  const { found } = await readAll(shopify({ source, http, log: recordingLog() }));
  return found.flatMap((raw) => {
    const result = normalizeProduct(raw, source);
    return "product" in result ? [result.product] : [];
  });
}

export async function sizesInListing(store: string, handle: string): Promise<SizedOption[]> {
  const { variants } = await findProduct(store, handle);
  return variants.map(({ title, dimensions }) => ({ title, sides: sidesOf(dimensions) }));
}

export async function sizesOnPage(store: string, handle: string): Promise<SizedOption[]> {
  const product = await findProduct(store, handle);
  const page = await readFile(new URL(`${store}.${handle}${PAGE_ENDING}`, FOLDER), "utf8");
  const { html } = pageSchema.parse(JSON.parse(page));
  const { sizes } = sizesFromPage(product, html, await findSource(store), null);
  return product.variants.map(({ title }, index) => ({ title, sides: sidesOf(itemAt(sizes, index).dimensions) }));
}

async function findSource(store: string): Promise<Source> {
  const sources = await listSources();
  return itemAt(
    sources.filter(({ id }) => id === store),
    0,
  );
}

async function findProduct(store: string, handle: string): Promise<ProductRecord> {
  const products = await savedListing(store);
  return itemAt(
    products.filter(({ url }) => url.endsWith(`/${handle}`)),
    0,
  );
}

function sidesOf({ widthCm, depthCm, heightCm }: Dimensions): Sides {
  return [widthCm, depthCm, heightCm];
}
