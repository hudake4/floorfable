import { expect, it } from "vitest";

import { loadSources, parseSources } from "./sources.ts";

const GOOD = { id: "a", name: "A", type: "shopify", baseUrl: "https://a.test" };

const MISTAKES = [
  { id: "Not OK" },
  { type: "magento" },
  { baseUrl: "not a url" },
  { baseUrl: "ftp://a.test" },
  { currency: "dollars" },
  { productUrlPattern: "(" },
  { detailpages: true },
];

it("fills in the usual settings", () => {
  expect(parseSources([GOOD])).toMatchObject([
    { enabled: true, currency: "USD", defaultUnit: "in", detailPages: false, maxDetailPages: 150, maxPages: 2000 },
  ]);
});

it.each(MISTAKES)("turns away a store with a mistake in it: %j", (mistake) => {
  expect(() => parseSources([{ ...GOOD, ...mistake }])).toThrow();
});

it("turns away two stores with one id", () => {
  expect(() => parseSources([GOOD, GOOD])).toThrow(/share the id "a"/u);
});

it("accepts the list that ships with the service", async () => {
  const sources = await loadSources(new URL("../sources.json", import.meta.url));
  expect(sources.length).toBeGreaterThan(0);
  expect(sources.some(({ imageRightsConfirmed }) => imageRightsConfirmed)).toBe(false);
});

it("names the file when it can't be read", async () => {
  await expect(loadSources("/nowhere/sources.json")).rejects.toThrow(
    /Couldn't read the list of stores at \/nowhere\/sources\.json/u,
  );
});
