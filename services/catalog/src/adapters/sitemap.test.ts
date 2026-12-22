import { expect, it } from "vitest";

import { fakeHttp, httpFailure } from "../../test/support/fake-http.ts";
import type { FakeHttp, Reply } from "../../test/support/fake-http.ts";
import { recordingLog } from "../../test/support/logs.ts";
import { makeSource, productPage, sitemapOf } from "../../test/support/make.ts";
import { readAll } from "../../test/support/read-all.ts";
import type { AllRead } from "../../test/support/read-all.ts";
import { RobotsError } from "../robots-error.ts";
import { externalIdOf, sitemap } from "./sitemap.ts";

const ARIA = "https://shop.test/products/aria-sofa";
const OSLO = "https://shop.test/products/oslo-desk";
const PRODUCTS = "https://shop.test/sitemap-products.xml";
const PAGES = "https://shop.test/sitemap-pages.xml";

const SHOP: Readonly<Record<string, Reply>> = {
  "https://shop.test/sitemap.xml": `<sitemapindex><sitemap><loc>${PRODUCTS}</loc></sitemap><sitemap><loc>${PAGES}</loc></sitemap></sitemapindex>`,
  [PRODUCTS]: sitemapOf([ARIA, OSLO, "https://elsewhere.test/products/not-ours", "https://shop.test/about"]),
  [PAGES]: sitemapOf(["https://shop.test/pages/contact"]),
  [ARIA]: productPage({ name: "Aria Sofa", text: 'Dimensions: 84"W x 36"D x 32"H' }),
  [OSLO]: productPage({ name: "Oslo Desk", price: "450.00", breadcrumbs: ["Home", "Desks"] }),
};

function shopWith(changes: Readonly<Record<string, Reply>> = {}): FakeHttp {
  return fakeHttp({ ...SHOP, ...changes });
}

function shopAnswering(count: number, reply: Reply): FakeHttp {
  const urls = Array.from({ length: count }, (_, index) => `https://shop.test/products/p${index}`);
  const pages = urls.map((url): [string, Reply] => [url, reply]);
  return fakeHttp({ "https://shop.test/sitemap.xml": sitemapOf(urls), ...Object.fromEntries(pages) });
}

async function read(http: FakeHttp, overrides: Readonly<Record<string, unknown>> = {}): Promise<AllRead> {
  return readAll(sitemap({ source: makeSource({ type: "sitemap", ...overrides }), http, log: recordingLog() }));
}

it("follows the sitemap to the product pages of this store only", async () => {
  const http = shopWith();
  const { found } = await read(http);
  expect(found).toMatchObject([
    { title: "Aria Sofa", externalId: "products/aria-sofa", url: ARIA, breadcrumbs: ["Home", "Sofas"] },
    { title: "Oslo Desk" },
  ]);
  expect(http.requests).not.toContain("https://elsewhere.test/products/not-ours");
  expect(http.requests).not.toContain("https://shop.test/about");
});

it("hands on the words around the size, and says it read the page itself", async () => {
  const page = productPage({ name: "Aria Sofa", text: '<div class="dimensions">84"W x 36"D x 32"H</div>' });
  const { found } = await read(shopWith({ [ARIA]: page }));
  expect(found[0]).toMatchObject({ sizeText: '84"W x 36"D x 32"H', fromPage: true });
});

it("calls a reading complete when it saw the whole store, unreadable pages included", async () => {
  expect(await read(shopWith())).toMatchObject({ report: { complete: true, stillListed: [] } });
  expect(await read(shopWith({ [ARIA]: httpFailure(500) }))).toMatchObject({
    report: { complete: true, stillListed: ["products/aria-sofa"] },
  });
});

it("calls a reading incomplete when part of the store was out of reach", async () => {
  expect(await read(shopWith(), { maxPages: 1 })).toMatchObject({
    report: { complete: false, stillListed: ["products/oslo-desk"] },
  });
  expect(await read(shopWith({ [PAGES]: httpFailure(503) }))).toMatchObject({ report: { complete: false } });
  const challenge = shopWith({ [PAGES]: "<html>Checking your browser</html>" });
  expect(await read(challenge)).toMatchObject({ report: { complete: false } });
});

it("stops soon after a store starts refusing it", async () => {
  const http = shopAnswering(200, { status: 403 });
  await expect(read(http)).rejects.toThrow(/refusing us/u);
  expect(http.requests).toHaveLength(6);
});

it("gives up on a store whose pages keep failing", async () => {
  const http = shopAnswering(30, httpFailure(500));
  await expect(read(http)).rejects.toThrow(/500/u);
  expect(http.requests).toHaveLength(16);
});

it("tells products apart by the query when that is where the id is", () => {
  expect(externalIdOf("https://shop.test/product?id=1&utm_source=x")).toBe("product?id=1");
  expect(externalIdOf("https://shop.test/product?id=2")).toBe("product?id=2");
});

it("uses the pattern and limits it was given", async () => {
  const matching = await read(shopWith(), { productUrlPattern: "oslo", maxPages: 5 });
  expect(matching.found).toHaveLength(1);
  const limited = await read(shopWith(), { maxPages: 1 });
  expect(limited.found).toHaveLength(1);
});

it("skips pages that aren't products or can't be read, and keeps going", async () => {
  const { found } = await read(shopWith({ [ARIA]: "<html>No product markup</html>", [OSLO]: httpFailure(500) }));
  expect(found).toEqual([]);
});

it("goes around pages that robots.txt asks it to stay out of", async () => {
  const refusal = new RobotsError("robots.txt asks bots not to fetch /products/aria-sofa", true);
  const { found } = await read(shopWith({ [ARIA]: refusal }));
  expect(found.map(({ title }) => title)).toEqual(["Oslo Desk"]);
});

it("fails clearly when the sitemap itself is missing", async () => {
  await expect(read(fakeHttp({}))).rejects.toThrow(/sitemap/u);
});
