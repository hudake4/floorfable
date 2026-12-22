import { readdirSync, readFileSync } from "node:fs";
import { gunzipSync } from "node:zlib";

import { describe, expect, it } from "vitest";

import { shopify } from "../src/adapters/shopify.ts";
import { loadSources } from "../src/config.ts";
import { silentLogger } from "../src/log.ts";
import { normalizeProduct } from "../src/normalize.ts";
import { sizesFromPage } from "../src/scraper.ts";
import { fakeHttp } from "../src/testing.ts";
import type { ProductRecord } from "../src/types.ts";

/**
 * Real listings and product pages, saved in December 2026 from every store in `sources.json`. Pages have their scripts,
 * drawings and pictures cut out and are otherwise as served, inline styles and other products' sizes included.
 */

const folder = new URL("fixtures/", import.meta.url);
const sources = loadSources(
  new URL("../sources.json", import.meta.url).pathname.replace(/^\/(?=[A-Z]:)/i, "").replaceAll("%20", " "),
);
const pages = readdirSync(folder).filter((name) => name.endsWith(".html.gz"));

async function listed(id: string): Promise<ProductRecord[]> {
  const source = sources.find((s) => s.id === id)!;
  const { origin } = new URL(source.baseUrl);
  const http = fakeHttp({
    [`${origin}/products.json?limit=250&page=1`]: readFileSync(new URL(`${id}.products.json`, folder), "utf8"),
  });
  const found: ProductRecord[] = [];
  for await (const raw of shopify({ source, http, log: silentLogger })) {
    const result = normalizeProduct(raw, source);
    if ("product" in result) {
      found.push(result.product);
    }
  }
  return found;
}

type Row = [title: string | null, width: number | null, depth: number | null, height: number | null];
const rows = (
  sizes: { dimensions: { widthCm: number | null; depthCm: number | null; heightCm: number | null } }[],
  titles: (string | null)[],
): Row[] => sizes.map(({ dimensions: d }, i) => [titles[i]!, d.widthCm, d.depthCm, d.heightCm]);

async function fromPage(store: string, handle: string): Promise<Row[]> {
  const product = (await listed(store)).find((p) => p.url.endsWith(`/${handle}`))!;
  const html = gunzipSync(readFileSync(new URL(`${store}.${handle}.html.gz`, folder))).toString("utf8");
  const { sizes } = sizesFromPage(
    product,
    html,
    sources.find((s) => s.id === store)!,
    null,
  );
  return rows(
    sizes,
    product.variants.map((v) => v.title),
  );
}
const fromListing = async (store: string, handle: string) => {
  const product = (await listed(store)).find((p) => p.url.endsWith(`/${handle}`))!;
  return rows(
    product.variants,
    product.variants.map((v) => v.title),
  );
};

describe("saved store pages", () => {
  it("cover every store we read", () => {
    for (const { id } of sources) {
      expect(
        pages.some((name) => name.startsWith(`${id}.`)),
        id,
      ).toBe(true);
    }
  });

  it("never give a size that came from the page's layout", async () => {
    for (const { id } of sources) {
      const products = await listed(id);
      expect(products.length, id).toBeGreaterThan(0);
      for (const page of pages.filter((name) => name.startsWith(`${id}.`))) {
        // 254 cm is what "width: 100%" used to turn into. Maiden Home really does sell a sofa 100 inches wide.
        const rows = await fromPage(id, page.slice(id.length + 1, -".html.gz".length));
        for (const row of rows) {
          if (!row[0]?.includes('100"')) expect(row, page).not.toContain(254);
        }
      }
    }
  });

  it("Medley: a list of sizes under a heading, with the seat's left out", async () => {
    expect(await fromPage("medley", "clara-swivel-chair-in-natural-latex")).toEqual([[null, 86.4, 86.4, 76.2]]);
  });

  it("Medley: options named by their footprint", async () => {
    const [first] = await fromListing("medley", "rio-grand-ottoman-in-natural-latex");
    expect(first).toEqual(['30" x 22" / Cafe', 76.2, 55.9, null]);
  });

  it("Albany Park: the overall size, not the seat's or the arms'", async () => {
    for (const row of await fromPage("albany-park", "lido-chaise-sectional")) {
      expect(row.slice(1)).toEqual([275.6, 157.5, 83.8]);
    }
    for (const row of await fromPage("albany-park", "kova-box-armchair")) {
      expect(row.slice(1)).toEqual([119.4, 101.6, 61]);
    }
  });

  it("Burrow: this shelf's size, not the ones its shared questions mention", async () => {
    for (const row of await fromPage("burrow", "title-triple-fully-open-bookshelf")) {
      expect(row.slice(1)).toEqual([228.6, 34.3, 180.3]);
    }
  });

  it("Burrow: rugs measured in feet and inches", async () => {
    const [runner, small] = await fromPage("burrow", "felix-rug");
    expect(runner!.slice(1)).toEqual([243.8, 78.7, null]);
    expect(small!.slice(1)).toEqual([213.4, 160, null]);
  });

  it("Floyd: a table whose options carry their full size", async () => {
    expect((await fromPage("floyd", "the-lift-off-coffee-table"))[0]!.slice(1)).toEqual([170.2, 45.7, 38.1]);
  });

  it("Floyd: says nothing when a page lists several sizes and doesn't say which option is which", async () => {
    for (const row of await fromPage("floyd", "two-piece-form-sectional_ltp")) {
      expect(row.slice(1)).toEqual([null, null, 69.6]);
    }
    for (const row of await fromPage("floyd", "the-bed-frame")) {
      expect(row.slice(1, 3)).toEqual([null, null]);
    }
  });

  it("Maiden Home: refuses its product pages, so only the width in an option's name is known", async () => {
    const [first] = await fromPage("maiden-home", "the-carmine-sofa-nubuck-leather-tide");
    expect(first!.slice(1)).toEqual([152.4, null, null]);
  });
});
