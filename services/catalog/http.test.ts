import { describe, expect, it } from "vitest";
import { createFetcher, HttpError, Robots, RobotsError } from "./http.ts";

type Reply = (() => Response) | Error;

/** A store that answers from a table. Each reply is made fresh, so no body is ever shared between calls. */
function fakeWeb(replies: Record<string, Reply | Reply[]>) {
  const calls: { url: string; at: number; headers: Headers }[] = [];
  const queue = new Map(Object.entries(replies).map(([k, v]) => [k, Array.isArray(v) ? [...v] : [v]]));
  const fetchImpl = (async (input: URL | string, init?: RequestInit) => {
    const url = new URL(input);
    calls.push({ url: url.href, at: Date.now(), headers: new Headers(init?.headers) });
    const list = queue.get(url.href);
    const reply = list && (list.length > 1 ? list.shift()! : list[0]!);
    if (!reply) return new Response("not found", { status: 404 });
    if (reply instanceof Error) throw reply;
    return reply();
  }) as typeof fetch;
  return { calls, fetch: fetchImpl };
}

/** Sleeps that take no time but remember how long they were asked to wait. */
function noWaiting() {
  const waits: number[] = [];
  return { waits, sleep: async (ms: number) => void waits.push(ms) };
}

const text = (body: string, init?: ResponseInit): Reply => () => new Response(body, init);
const base = { userAgent: "FloorfableCatalogBot/0.1", delayMs: 1000 };
const quick = { userAgent: "FloorfableCatalogBot/0.1", delayMs: 40 };
/** Timers are coarse on some systems, so only check that callers are clearly held apart. */

describe("Robots", () => {
  const rules = Robots.parse(
    `User-agent: *
Disallow: /cart
Disallow: /collections/*+*
Allow: /cart/public
Crawl-delay: 2

User-agent: floorfablecatalogbot
Disallow: /private$
`,
    "FloorfableCatalogBot",
  );

  it("uses the group that names us instead of the general one", () => {
    expect(rules.allows("/private")).toBe(false);
    expect(rules.allows("/private/page")).toBe(true);
    expect(rules.allows("/cart")).toBe(true);
  });

  it("follows the general group, wildcards and the longest match", () => {
    const general = Robots.parse("User-agent: *\nDisallow: /cart\nDisallow: /collections/*+*\nAllow: /cart/public\nCrawl-delay: 2", "SomeoneElse");
    expect(general.allows("/cart")).toBe(false);
    expect(general.allows("/cart/public")).toBe(true);
    expect(general.allows("/collections/sofas+red")).toBe(false);
    expect(general.allows("/collections/sofas")).toBe(true);
    expect(general.allows("/products.json?limit=250")).toBe(true);
    expect(general.crawlDelayMs).toBe(2000);
  });

  it("treats an empty Disallow as permission", () => {
    expect(Robots.parse("User-agent: *\nDisallow:", "x").allows("/anything")).toBe(true);
  });

  it("shares one group between consecutive User-agent lines", () => {
    const shared = Robots.parse("User-agent: a\nUser-agent: b\nDisallow: /x", "b");
    expect(shared.allows("/x")).toBe(false);
  });
});

describe("createFetcher", () => {
  it("says who it is", async () => {
    const web = fakeWeb({ "https://shop.test/robots.txt": text("User-agent: *\nAllow: /"), "https://shop.test/a": text("hi") });
    const http = createFetcher({ ...base, ...web, ...noWaiting() });
    expect((await http.get("https://shop.test/a")).text).toBe("hi");
    expect(web.calls.every((c) => c.headers.get("user-agent") === "FloorfableCatalogBot/0.1")).toBe(true);
  });

  it("waits between requests to the same site but not between sites", async () => {
    const web = fakeWeb({ "https://a.test/1": text("1"), "https://a.test/2": text("2"), "https://b.test/1": text("3") });
    const http = createFetcher({ ...quick, fetch: web.fetch });
    await http.get("https://a.test/1");
    await http.get("https://a.test/2");
    await http.get("https://b.test/1");
    const at = Object.fromEntries(web.calls.map((c) => [c.url, c.at]));
    expect(at["https://a.test/1"]! - at["https://a.test/robots.txt"]!).toBeGreaterThanOrEqual(quick.delayMs / 2);
    expect(at["https://a.test/2"]! - at["https://a.test/1"]!).toBeGreaterThanOrEqual(quick.delayMs / 2);
    // The second site had nothing to wait for: its first request goes out as soon as it is asked for.
    expect(at["https://b.test/robots.txt"]! - at["https://a.test/2"]!).toBeLessThan(quick.delayMs);
  });

  it("keeps simultaneous callers in line", async () => {
    const web = fakeWeb({});
    const http = createFetcher({ ...quick, fetch: web.fetch });
    await Promise.all([1, 2, 3].map((n) => http.get(`https://a.test/${n}`)));
    const times = web.calls.filter((c) => !c.url.endsWith("robots.txt")).map((c) => c.at);
    expect(times[1]! - times[0]!).toBeGreaterThanOrEqual(quick.delayMs / 2);
    expect(times[2]! - times[1]!).toBeGreaterThanOrEqual(quick.delayMs / 2);
  });

  it("slows down to the store's crawl delay", async () => {
    const web = fakeWeb({ "https://a.test/robots.txt": text("User-agent: *\nCrawl-delay: 0.12") });
    const http = createFetcher({ ...quick, fetch: web.fetch });
    await http.get("https://a.test/1");
    await http.get("https://a.test/2");
    const [one, two] = web.calls.filter((c) => !c.url.endsWith("robots.txt"));
    expect(two!.at - one!.at).toBeGreaterThanOrEqual(60);
  });

  it("refuses what robots.txt forbids, without asking the store", async () => {
    const web = fakeWeb({ "https://a.test/robots.txt": text("User-agent: *\nDisallow: /secret") });
    const http = createFetcher({ ...base, ...web, ...noWaiting() });
    await expect(http.get("https://a.test/secret/page")).rejects.toBeInstanceOf(RobotsError);
    expect(web.calls.map((c) => c.url)).toEqual(["https://a.test/robots.txt"]);
  });

  it("reads robots.txt once per site", async () => {
    const web = fakeWeb({});
    const http = createFetcher({ ...base, ...web, ...noWaiting() });
    await http.get("https://a.test/1");
    await http.get("https://a.test/2");
    expect(web.calls.filter((c) => c.url.endsWith("robots.txt"))).toHaveLength(1);
  });

  it("goes ahead when robots.txt is missing but stops when it can't be read", async () => {
    const missing = fakeWeb({ "https://a.test/robots.txt": text("", { status: 404 }), "https://a.test/x": text("ok") });
    expect((await createFetcher({ ...base, ...missing, ...noWaiting() }).get("https://a.test/x")).text).toBe("ok");

    const broken = fakeWeb({ "https://a.test/robots.txt": text("", { status: 503 }) });
    await expect(createFetcher({ ...base, ...broken, ...noWaiting(), retries: 1 }).get("https://a.test/x")).rejects.toBeInstanceOf(RobotsError);
  });

  it("tries again after a busy answer and honours Retry-After", async () => {
    const web = fakeWeb({ "https://a.test/x": [text("busy", { status: 429, headers: { "retry-after": "7" } }), text("ok")] });
    const waiting = noWaiting();
    const http = createFetcher({ ...base, ...web, ...waiting });
    expect((await http.get("https://a.test/x")).text).toBe("ok");
    expect(waiting.waits).toContain(7000);
  });

  it("backs off after network errors and gives up in the end", async () => {
    const web = fakeWeb({ "https://a.test/x": new TypeError("fetch failed") });
    const waiting = noWaiting();
    const http = createFetcher({ ...base, delayMs: 0, ...web, ...waiting, retries: 2 });
    await expect(http.get("https://a.test/x")).rejects.toThrow(/Couldn't reach a\.test/);
    expect(web.calls.filter((c) => c.url.endsWith("/x"))).toHaveLength(3);
    // The pauses double each time: 1 s after the first failure, 2 s after the second.
    expect(waiting.waits).toEqual([1000, 2000]);
  });

  it("gives up on a store that keeps saying it is busy", async () => {
    const web = fakeWeb({ "https://a.test/x": text("busy", { status: 503 }) });
    const http = createFetcher({ ...base, ...web, ...noWaiting(), retries: 1 });
    await expect(http.get("https://a.test/x")).rejects.toMatchObject({ name: "HttpError", status: 503 });
  });

  it("hands back other errors, such as a missing page, instead of throwing", async () => {
    const web = fakeWeb({ "https://a.test/gone": text("nope", { status: 404 }) });
    const response = await createFetcher({ ...base, ...web, ...noWaiting() }).get("https://a.test/gone");
    expect(response).toMatchObject({ status: 404, ok: false });
  });

  it("refuses files that announce themselves as too big", async () => {
    const web = fakeWeb({ "https://a.test/big": text("x", { headers: { "content-length": "999999" } }) });
    const http = createFetcher({ ...base, ...web, ...noWaiting(), maxBytes: 1000 });
    await expect(http.get("https://a.test/big")).rejects.toBeInstanceOf(HttpError);
  });

  it("only speaks http and https", async () => {
    const http = createFetcher({ ...base, ...fakeWeb({}), ...noWaiting() });
    await expect(http.get("file:///etc/passwd")).rejects.toBeInstanceOf(HttpError);
  });

  it("stops when asked to", async () => {
    const controller = new AbortController();
    controller.abort();
    const http = createFetcher({ ...base, ...fakeWeb({}), ...noWaiting(), signal: controller.signal });
    await expect(http.get("https://a.test/x")).rejects.toThrow();
  });
});

describe("Robots group choice", () => {
  it("only takes a group for a name that is exactly ours, not one that happens to be part of it", () => {
    const text = "User-agent: bot\nDisallow: /\n\nUser-agent: *\nDisallow: /cart";
    const rules = Robots.parse(text, "FloorfableCatalogBot");
    expect(rules.allows("/products.json")).toBe(true);
    expect(rules.allows("/cart")).toBe(false);
  });
});
