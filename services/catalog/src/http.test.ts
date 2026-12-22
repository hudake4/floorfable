import { expect, it } from "vitest";

import { fakeWeb, page, pagesAsked } from "../test/support/fake-web.ts";
import type { FakeWeb } from "../test/support/fake-web.ts";
import type { HttpClient } from "./http-types.ts";
import { createFetcher } from "./http.ts";
import { itemAt } from "./item-at.ts";

const DELAY_MS = 40;

function withRealWaits({ userAgent, fetch }: FakeWeb): HttpClient {
  return createFetcher({ userAgent, fetch, delayMs: DELAY_MS });
}

function gapBetween({ calls }: FakeWeb, first: string, second: string): number {
  const timeOf = (wanted: string): number =>
    itemAt(
      calls.filter(({ url }) => url === wanted),
      0,
    ).at;
  return timeOf(second) - timeOf(first);
}

it("says who it is", async () => {
  const web = fakeWeb({ "https://shop.test/a": page("hi") });
  expect(await createFetcher(web).get("https://shop.test/a")).toMatchObject({ text: "hi" });
  const names = web.calls.map(({ headers }) => headers.get("user-agent"));
  expect(names).toEqual(["FloorfableCatalogBot/0.1", "FloorfableCatalogBot/0.1"]);
});

it("waits between requests to the same site but not between sites", async () => {
  const web = fakeWeb({});
  const http = withRealWaits(web);
  await http.get("https://a.test/1");
  await http.get("https://a.test/2");
  await http.get("https://b.test/1");
  expect(gapBetween(web, "https://a.test/robots.txt", "https://a.test/1")).toBeGreaterThanOrEqual(DELAY_MS / 2);
  expect(gapBetween(web, "https://a.test/1", "https://a.test/2")).toBeGreaterThanOrEqual(DELAY_MS / 2);
  expect(gapBetween(web, "https://a.test/2", "https://b.test/robots.txt")).toBeLessThan(DELAY_MS);
});

it("keeps simultaneous callers in line", async () => {
  const web = fakeWeb({});
  const http = withRealWaits(web);
  await Promise.all([1, 2, 3].map(async (number) => http.get(`https://a.test/${number}`)));
  const times = pagesAsked(web).map(({ at }) => at);
  expect(itemAt(times, 1) - itemAt(times, 0)).toBeGreaterThanOrEqual(DELAY_MS / 2);
  expect(itemAt(times, 2) - itemAt(times, 1)).toBeGreaterThanOrEqual(DELAY_MS / 2);
});

it("slows down to the store's crawl delay", async () => {
  const web = fakeWeb({ "https://a.test/robots.txt": page("User-agent: *\nCrawl-delay: 0.12") });
  const http = withRealWaits(web);
  await http.get("https://a.test/1");
  await http.get("https://a.test/2");
  expect(gapBetween(web, "https://a.test/1", "https://a.test/2")).toBeGreaterThanOrEqual(60);
});

it("refuses what robots.txt forbids, without asking the store", async () => {
  const web = fakeWeb({ "https://a.test/robots.txt": page("User-agent: *\nDisallow: /secret") });
  await expect(createFetcher(web).get("https://a.test/secret/page")).rejects.toMatchObject({ name: "RobotsError" });
  expect(web.calls.map(({ url }) => url)).toEqual(["https://a.test/robots.txt"]);
});

it("reads robots.txt once per site", async () => {
  const web = fakeWeb({});
  const http = createFetcher(web);
  await http.get("https://a.test/1");
  await http.get("https://a.test/2");
  expect(web.calls.length - pagesAsked(web).length).toBe(1);
});

it("goes ahead when robots.txt is missing but stops when it can't be read", async () => {
  const missing = fakeWeb({ "https://a.test/x": page("ok") });
  expect(await createFetcher(missing).get("https://a.test/x")).toMatchObject({ text: "ok" });
  const broken = fakeWeb({ "https://a.test/robots.txt": page("", { status: 503 }) });
  const answer = createFetcher({ ...broken, retries: 1 }).get("https://a.test/x");
  await expect(answer).rejects.toMatchObject({ name: "RobotsError" });
});

it.each([401, 403])("stays out when robots.txt itself is refused with a %i", async (status) => {
  const web = fakeWeb({ "https://a.test/robots.txt": page("no", { status }), "https://a.test/x": page("ok") });
  await expect(createFetcher(web).get("https://a.test/x")).rejects.toMatchObject({ forbidden: true });
});

it("tries again after a busy answer and honours Retry-After", async () => {
  const busy = page("busy", { status: 429, headers: { "retry-after": "7" } });
  const web = fakeWeb({ "https://a.test/x": [busy, page("ok")] });
  expect(await createFetcher(web).get("https://a.test/x")).toMatchObject({ text: "ok" });
  expect(web.waits).toContain(7000);
});

it("backs off twice as long after each network error and gives up in the end", async () => {
  const web = fakeWeb({ "https://a.test/x": new TypeError("fetch failed") });
  const http = createFetcher({ ...web, delayMs: 0, retries: 2 });
  await expect(http.get("https://a.test/x")).rejects.toThrow(/Couldn't reach a\.test/u);
  expect(pagesAsked(web)).toHaveLength(3);
  expect(web.waits).toEqual([1000, 2000]);
});

it("gives up on a store that keeps saying it is busy", async () => {
  const web = fakeWeb({ "https://a.test/x": page("busy", { status: 503 }) });
  const answer = createFetcher({ ...web, retries: 1 }).get("https://a.test/x");
  await expect(answer).rejects.toMatchObject({ name: "HttpError", status: 503 });
});

it("hands back other errors, such as a missing page, instead of throwing", async () => {
  const web = fakeWeb({ "https://a.test/gone": page("nope", { status: 404 }) });
  expect(await createFetcher(web).get("https://a.test/gone")).toMatchObject({ status: 404, ok: false });
});
