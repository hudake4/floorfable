import { describe, expect, it } from "vitest";

import { createFetcher, HttpError, RobotsError } from "./http.ts";
import type { FetchLike } from "./http.ts";
import { isPublicAddress, publicLookup } from "./net.ts";
import { matchesPattern, Robots } from "./robots.ts";

type Reply = (() => Response) | Error;

/** A store that answers from a table. Each reply is made fresh, so no body is ever shared between calls. */
function fakeWeb(replies: Record<string, Reply | Reply[]>) {
  const calls: { url: string; at: number; headers: Headers }[] = [];
  const queue = new Map(Object.entries(replies).map(([k, v]) => [k, Array.isArray(v) ? [...v] : [v]]));
  const fetchImpl = (async (input, init) => {
    const url = new URL(input);
    calls.push({ url: url.href, at: Date.now(), headers: new Headers(init?.headers) });
    const list = queue.get(url.href);
    const reply = list && (list.length > 1 ? list.shift()! : list[0]!);
    if (!reply) {
      return new Response("not found", { status: 404 });
    }
    if (reply instanceof Error) {
      throw reply;
    }
    return reply();
  }) satisfies FetchLike;
  return { calls, fetch: fetchImpl };
}

/** Sleeps that take no time but remember how long they were asked to wait. */
function noWaiting() {
  const waits: number[] = [];
  return { waits, sleep: async (ms: number) => void waits.push(ms) };
}

const text =
  (body: string, init?: ResponseInit): Reply =>
  () =>
    new Response(body, init);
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
    const general = Robots.parse(
      "User-agent: *\nDisallow: /cart\nDisallow: /collections/*+*\nAllow: /cart/public\nCrawl-delay: 2",
      "SomeoneElse",
    );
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
    const web = fakeWeb({
      "https://shop.test/robots.txt": text("User-agent: *\nAllow: /"),
      "https://shop.test/a": text("hi"),
    });
    const http = createFetcher({ ...base, ...web, ...noWaiting() });
    expect((await http.get("https://shop.test/a")).text).toBe("hi");
    expect(web.calls.every((c) => c.headers.get("user-agent") === "FloorfableCatalogBot/0.1")).toBe(true);
  });

  it("waits between requests to the same site but not between sites", async () => {
    const web = fakeWeb({
      "https://a.test/1": text("1"),
      "https://a.test/2": text("2"),
      "https://b.test/1": text("3"),
    });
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
    await Promise.all([1, 2, 3].map(async (n) => http.get(`https://a.test/${n}`)));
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
    await expect(
      createFetcher({ ...base, ...broken, ...noWaiting(), retries: 1 }).get("https://a.test/x"),
    ).rejects.toBeInstanceOf(RobotsError);
  });

  it("tries again after a busy answer and honours Retry-After", async () => {
    const web = fakeWeb({
      "https://a.test/x": [text("busy", { status: 429, headers: { "retry-after": "7" } }), text("ok")],
    });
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

describe("addresses the service won't call", () => {
  it("knows the open internet from everything else", () => {
    for (const ip of [
      "127.0.0.1",
      "10.1.2.3",
      "172.16.0.1",
      "192.168.1.1",
      "169.254.169.254",
      "100.64.0.1",
      "0.0.0.0",
      "::1",
      "fd00::1",
      "fe80::1",
      "::ffff:127.0.0.1",
      "64:ff9b::a00:1",
      "2002:7f00:1::",
      "nonsense",
    ]) {
      expect(isPublicAddress(ip), ip).toBe(false);
    }
    for (const ip of ["8.8.8.8", "172.15.0.1", "2606:4700:4700::1111"]) {
      expect(isPublicAddress(ip), ip).toBe(true);
    }
  });

  it("refuses private addresses however they are written, without a request", async () => {
    for (const url of [
      "http://127.0.0.1/",
      "http://169.254.169.254/latest/meta-data",
      "http://2130706433/",
      "http://0x7f.1/",
      "http://[::1]/",
      "http://localhost:4100/",
      "http://db.internal/",
    ]) {
      const web = fakeWeb({});
      await expect(createFetcher({ ...base, ...web, ...noWaiting() }).get(url), url).rejects.toBeInstanceOf(HttpError);
      expect(web.calls).toEqual([]);
    }
  });

  it("refuses names that lead to a private address, even among public ones", async () => {
    const ask = async (addresses: string[]) =>
      new Promise((resolve) =>
        publicLookup((_, __, done) =>
          done(
            null,
            addresses.map((address) => ({ address, family: 4 })),
          ),
        )("shop.test", {}, (error, address) => resolve(error?.message ?? address)),
      );
    expect(await ask(["8.8.8.8"])).toBe("8.8.8.8");
    expect(await ask(["10.0.0.5"])).toMatch(/isn't on the public internet/);
    expect(await ask(["8.8.8.8", "169.254.169.254"])).toMatch(/isn't on the public internet/);
  });

  it("checks the address a real connection would use", async () => {
    const http = createFetcher({ ...base, delayMs: 0, retries: 0, timeoutMs: 5000 });
    await expect(http.get("http://localtest.invalid/")).rejects.toThrow();
    await http.close();
  });
});

describe("redirects", () => {
  const to =
    (location: string, status = 302): Reply =>
    () =>
      new Response(null, { status, headers: { location } });
  const get = (replies: Parameters<typeof fakeWeb>[0], url = "https://a.test/x") => {
    const web = fakeWeb(replies);
    return { web, answer: createFetcher({ ...base, ...web, ...noWaiting() }).get(url) };
  };

  it("follows one within the store", async () => {
    const { answer } = get({ "https://a.test/x": to("https://www.a.test/y"), "https://www.a.test/y": text("moved") });
    expect(await answer).toMatchObject({ text: "moved", url: "https://www.a.test/y" });
  });

  it("checks every step: other sites, private addresses, robots.txt, loops and lost encryption", async () => {
    const elsewhere = get({ "https://a.test/x": to("https://evil.test/") });
    await expect(elsewhere.answer).rejects.toThrow(/another site/);
    expect(elsewhere.web.calls.some((c) => c.url.includes("evil"))).toBe(false);

    const metadata = get({ "https://a.test/x": to("https://169.254.169.254/latest") });
    await expect(metadata.answer).rejects.toThrow(/public internet/);
    await expect(
      get({ "https://a.test/robots.txt": text("User-agent: *\nDisallow: /secret"), "https://a.test/x": to("/secret") })
        .answer,
    ).rejects.toBeInstanceOf(RobotsError);
    await expect(get({ "https://a.test/x": to("/x") }).answer).rejects.toThrow(/redirects more than/);
    await expect(get({ "https://a.test/x": to("http://a.test/y") }).answer).rejects.toThrow(/unencrypted/);
    await expect(get({ "https://a.test/x": to("file:///etc/passwd") }).answer).rejects.toThrow();
  });

  it("lets a picture live on another public host, but not a private one", async () => {
    const web = fakeWeb({
      "https://a.test/p.jpg": to("https://cdn.test/p.jpg"),
      "https://cdn.test/p.jpg": text("jpeg"),
      "https://a.test/bad.jpg": to("https://10.0.0.1/p.jpg"),
    });
    const http = createFetcher({ ...base, ...web, ...noWaiting() });
    expect((await http.download("https://a.test/p.jpg", { maxBytes: 100 })).bytes.toString()).toBe("jpeg");
    await expect(http.download("https://a.test/bad.jpg", { maxBytes: 100 })).rejects.toThrow(/public internet/);
  });
});

describe("size limit", () => {
  it("stops reading a body that never said how big it is", async () => {
    let sent = 0;
    const endless = () =>
      new Response(new ReadableStream({ pull: (c) => c.enqueue(new Uint8Array(1000).fill((sent += 1000) % 7)) }));
    const web = fakeWeb({ "https://a.test/x": endless });
    await expect(
      createFetcher({ ...base, ...web, ...noWaiting(), maxBytes: 10_000 }).get("https://a.test/x"),
    ).rejects.toThrow(/bigger than 10000/);
    expect(sent).toBeLessThan(20_000);
  });
});

describe("stopping", () => {
  it("cuts a long wait short", async () => {
    const controller = new AbortController();
    const web = fakeWeb({ "https://a.test/x": text("busy", { status: 429, headers: { "retry-after": "60" } }) });
    const answer = createFetcher({ ...base, delayMs: 0, fetch: web.fetch, signal: controller.signal }).get(
      "https://a.test/x",
    );
    setTimeout(() => controller.abort(), 50);
    const started = Date.now();
    await expect(answer).rejects.toThrow();
    expect(Date.now() - started).toBeLessThan(2000);
  });
});

describe("robots.txt patterns", () => {
  it("matches wildcards and end marks", () => {
    expect(matchesPattern("/a*b$", "/axxb")).toBe(true);
    expect(matchesPattern("/a*b$", "/abxb")).toBe(true);
    expect(matchesPattern("/a*b$", "/abx")).toBe(false);
    expect(matchesPattern("/ab*b$", "/ab")).toBe(false);
    expect(matchesPattern("*/cart", "/en/cart/1")).toBe(true);
    expect(matchesPattern("/x$", "/x/")).toBe(false);
  });

  it("takes no time over a pattern made to be slow", () => {
    const started = performance.now();
    expect(matchesPattern(`/${"*a".repeat(200)}*b`, `/${"a".repeat(20_000)}`)).toBe(false);
    expect(performance.now() - started).toBeLessThan(200);
  });

  it("stays out when robots.txt itself is refused", async () => {
    for (const status of [401, 403]) {
      const web = fakeWeb({ "https://a.test/robots.txt": text("no", { status }), "https://a.test/x": text("ok") });
      await expect(createFetcher({ ...base, ...web, ...noWaiting() }).get("https://a.test/x")).rejects.toMatchObject({
        forbidden: true,
      });
    }
  });
});

describe("Robots group choice", () => {
  it("knows its own name with a version after it, or cut short, and prefers the closest", () => {
    const parse = (text: string) => Robots.parse(text, "FloorfableCatalogBot");
    expect(parse("User-agent: FloorfableCatalogBot/1.0\nDisallow: /").allows("/x")).toBe(false);
    expect(parse("User-agent: floorfable\nDisallow: /").allows("/x")).toBe(false);
    expect(
      parse("User-agent: floorfable\nDisallow: /\n\nUser-agent: floorfablecatalogbot\nAllow: /").allows("/x"),
    ).toBe(true);
  });

  it("only takes a group for a name that is exactly ours, not one that happens to be part of it", () => {
    const text = "User-agent: bot\nDisallow: /\n\nUser-agent: *\nDisallow: /cart";
    const rules = Robots.parse(text, "FloorfableCatalogBot");
    expect(rules.allows("/products.json")).toBe(true);
    expect(rules.allows("/cart")).toBe(false);
  });
});
