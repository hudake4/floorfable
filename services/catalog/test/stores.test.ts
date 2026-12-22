import { expect, it } from "vitest";

import { inTurn } from "../src/in-turn.ts";
import { listSources, savedListing, savedPages, sizesInListing, sizesOnPage } from "./support/saved-stores.ts";
import type { Sides } from "./support/saved-stores.ts";

const WIDTH_100_PERCENT_READ_AS_INCHES = 254;

async function sidesOnPage(store: string, handle: string): Promise<Sides[]> {
  const options = await sizesOnPage(store, handle);
  return options.map(({ sides }) => sides);
}

async function differentSides(store: string, handle: string): Promise<Sides[]> {
  const sides = await sidesOnPage(store, handle);
  return [...new Map(sides.map((size) => [size.join("x"), size])).values()];
}

it("has saved a listing and a page from every store we read", async () => {
  const sources = await listSources();
  await inTurn(sources, async ({ id }) => {
    const [products, pages] = [await savedListing(id), await savedPages(id)];
    expect(products.length, id).toBeGreaterThan(0);
    expect(pages.length, id).toBeGreaterThan(0);
  });
});

it("never gives a size that came from the page's layout", async () => {
  const sources = await listSources();
  await inTurn(sources, async ({ id }) => {
    const options = await inTurn(await savedPages(id), async (handle) => sizesOnPage(id, handle));
    const notReally100Inches = options.flat().filter(({ title }) => title?.includes('100"') !== true);
    const lengths = notReally100Inches.flatMap(({ sides }) => sides);
    expect(lengths, id).not.toContain(WIDTH_100_PERCENT_READ_AS_INCHES);
  });
});

it("Medley: a list of sizes under a heading, with the seat's left out", async () => {
  expect(await sizesOnPage("medley", "clara-swivel-chair-in-natural-latex")).toEqual([
    { title: null, sides: [86.4, 86.4, 76.2] },
  ]);
});

it("Medley: options named by their footprint", async () => {
  const [first] = await sizesInListing("medley", "rio-grand-ottoman-in-natural-latex");
  expect(first).toEqual({ title: '30" x 22" / Cafe', sides: [76.2, 55.9, null] });
});

it("Albany Park: the overall size, not the seat's or the arms'", async () => {
  expect(await differentSides("albany-park", "lido-chaise-sectional")).toEqual([[275.6, 157.5, 83.8]]);
  expect(await differentSides("albany-park", "kova-box-armchair")).toEqual([[119.4, 101.6, 61]]);
});

it("Burrow: this shelf's size, not the ones its shared questions mention", async () => {
  expect(await differentSides("burrow", "title-triple-fully-open-bookshelf")).toEqual([[228.6, 34.3, 180.3]]);
});

it("Burrow: rugs measured in feet and inches", async () => {
  const [runner, small] = await sidesOnPage("burrow", "felix-rug");
  expect(runner).toEqual([243.8, 78.7, null]);
  expect(small).toEqual([213.4, 160, null]);
});

it("Floyd: a table whose options carry their full size", async () => {
  const [first] = await sidesOnPage("floyd", "the-lift-off-coffee-table");
  expect(first).toEqual([170.2, 45.7, 38.1]);
});

it("Floyd: says nothing when a page lists several sizes and doesn't say which option is which", async () => {
  expect(await differentSides("floyd", "two-piece-form-sectional_ltp")).toEqual([[null, null, 69.6]]);
  const beds = await sidesOnPage("floyd", "the-bed-frame");
  expect(beds.length).toBeGreaterThan(0);
  expect(beds.flatMap(([width, depth]) => [width, depth]).every((side) => side === null)).toBe(true);
});

it("Maiden Home: refuses its product pages, so only the width in an option's name is known", async () => {
  const [first] = await sidesOnPage("maiden-home", "the-carmine-sofa-nubuck-leather-tide");
  expect(first).toEqual([152.4, null, null]);
});
