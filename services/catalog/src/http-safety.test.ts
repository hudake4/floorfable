import { setTimeout as delay } from "node:timers/promises";

import { expect, it } from "vitest";

import { fakeWeb, page, redirect } from "../test/support/fake-web.ts";
import { createFetcher } from "./http.ts";

const START = "https://a.test/x";

it.each([
  "http://127.0.0.1/",
  "http://169.254.169.254/latest/meta-data",
  "http://2130706433/",
  "http://0x7f.1/",
  "http://[::1]/",
  "http://localhost:4100/",
  "http://db.internal/",
  "file:///etc/passwd",
])("refuses %s without a request", async (url) => {
  const web = fakeWeb({});
  await expect(createFetcher(web).get(url)).rejects.toMatchObject({ name: "HttpError" });
  expect(web.calls).toEqual([]);
});

it("checks the address a real connection would use", async () => {
  const http = createFetcher({ userAgent: "FloorfableCatalogBot/0.1", delayMs: 0, retries: 0, timeoutMs: 5000 });
  await expect(http.get("http://localtest.invalid/")).rejects.toThrow();
  await http.close();
});

it("follows a redirect within the store", async () => {
  const web = fakeWeb({ [START]: redirect("https://www.a.test/y"), "https://www.a.test/y": page("moved") });
  expect(await createFetcher(web).get(START)).toMatchObject({ text: "moved", url: "https://www.a.test/y" });
});

it("doesn't follow a page to another site", async () => {
  const web = fakeWeb({ [START]: redirect("https://evil.test/") });
  await expect(createFetcher(web).get(START)).rejects.toThrow(/another site/u);
  expect(web.calls.some(({ url }) => url.includes("evil"))).toBe(false);
});

it.each([
  { location: "https://169.254.169.254/latest", reason: /public internet/u },
  { location: "/x", reason: /redirects more than/u },
  { location: "http://a.test/y", reason: /unencrypted/u },
  { location: "file:///etc/passwd", reason: /./u },
])("doesn't follow a redirect to $location", async ({ location, reason }) => {
  await expect(createFetcher(fakeWeb({ [START]: redirect(location) })).get(START)).rejects.toThrow(reason);
});

it("asks robots.txt about where a redirect leads, too", async () => {
  const robots = page("User-agent: *\nDisallow: /secret");
  const web = fakeWeb({ "https://a.test/robots.txt": robots, [START]: redirect("/secret") });
  await expect(createFetcher(web).get(START)).rejects.toMatchObject({ name: "RobotsError" });
});

it("lets a picture live on another public host, but not a private one", async () => {
  const web = fakeWeb({
    "https://a.test/p.jpg": redirect("https://cdn.test/p.jpg"),
    "https://cdn.test/p.jpg": page("jpeg"),
    "https://a.test/bad.jpg": redirect("https://10.0.0.1/p.jpg"),
  });
  const http = createFetcher(web);
  const { bytes } = await http.download("https://a.test/p.jpg", { maxBytes: 100 });
  expect(bytes.toString()).toBe("jpeg");
  await expect(http.download("https://a.test/bad.jpg", { maxBytes: 100 })).rejects.toThrow(/public internet/u);
});

it("refuses files that announce themselves as too big", async () => {
  const web = fakeWeb({ [START]: page("x", { headers: { "content-length": "999999" } }) });
  const answer = createFetcher({ ...web, maxBytes: 1000 }).get(START);
  await expect(answer).rejects.toMatchObject({ name: "HttpError" });
});

it("stops reading a body that never said how big it is", async () => {
  let sent = 0;
  const endless = new ReadableStream<Uint8Array>({
    pull: (controller) => {
      sent += 1000;
      controller.enqueue(new Uint8Array(1000));
    },
  });
  const web = fakeWeb({ [START]: () => new Response(endless) });
  await expect(createFetcher({ ...web, maxBytes: 10_000 }).get(START)).rejects.toThrow(/bigger than 10000/u);
  expect(sent).toBeLessThan(20_000);
});

it("doesn't start once it was told to stop", async () => {
  const http = createFetcher({ ...fakeWeb({}), signal: AbortSignal.abort() });
  await expect(http.get(START)).rejects.toThrow();
});

it("cuts a long wait short", async () => {
  const controller = new AbortController();
  const { userAgent, fetch } = fakeWeb({ [START]: page("busy", { status: 429, headers: { "retry-after": "60" } }) });
  const started = Date.now();
  const answer = createFetcher({ userAgent, fetch, delayMs: 0, signal: controller.signal }).get(START);
  const refusal = expect(answer).rejects.toThrow();
  await delay(50);
  controller.abort();
  await refusal;
  expect(Date.now() - started).toBeLessThan(2000);
});
