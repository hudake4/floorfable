import { fileURLToPath } from "node:url";
import { describe, expect, it } from "vitest";
import { loadConfig, loadSources, parseSources } from "./config.ts";

describe("parseSources", () => {
  it("fills in the usual settings", () => {
    const [s] = parseSources([{ id: "medley", name: "Medley", type: "shopify", baseUrl: "https://medleyhome.com" }]);
    expect(s).toMatchObject({ enabled: true, currency: "USD", defaultUnit: "in", detailPages: false, maxDetailPages: 150, maxPages: 2000 });
  });

  it("turns away a store list with a mistake in it", () => {
    const ok = { id: "a", name: "A", type: "shopify", baseUrl: "https://a.test" };
    expect(() => parseSources([{ ...ok, id: "Not OK" }])).toThrow();
    expect(() => parseSources([{ ...ok, type: "magento" }])).toThrow();
    expect(() => parseSources([{ ...ok, baseUrl: "not a url" }])).toThrow();
    expect(() => parseSources([{ ...ok, baseUrl: "ftp://a.test" }])).toThrow();
    expect(() => parseSources([{ ...ok, currency: "dollars" }])).toThrow();
    expect(() => parseSources([{ ...ok, productUrlPattern: "(" }])).toThrow();
    expect(() => parseSources([{ ...ok, detailpages: true }])).toThrow();
    expect(() => parseSources([ok, ok])).toThrow(/share the id "a"/);
  });

  it("accepts the list that ships with the service", () => {
    const sources = loadSources(fileURLToPath(new URL("./sources.json", import.meta.url)));
    expect(sources.length).toBeGreaterThan(0);
    expect(sources.every((s) => s.type === "shopify" || s.type === "sitemap")).toBe(true);
  });

  it("names the file when it can't be read", () => {
    expect(() => loadSources("/nowhere/sources.json")).toThrow(/Couldn't read the list of stores at \/nowhere\/sources\.json/);
  });
});

describe("loadConfig", () => {
  it("has sensible settings with nothing set", () => {
    const c = loadConfig({}, "/app");
    expect(c).toMatchObject({ host: "127.0.0.1", port: 4100, token: null, refreshMs: 6 * 3_600_000, retryMs: 30 * 60_000, requestDelayMs: 1000, schedule: true, userAgent: "FloorfableCatalogBot/0.1" });
    expect(c.databasePath.replace(/\\/g, "/")).toMatch(/\/app\/\.cache\/catalog\/catalog\.db$/);
  });

  it("reads settings from the environment", () => {
    const c = loadConfig({ CATALOG_PORT: "5000", CATALOG_REFRESH_HOURS: "1", CATALOG_REQUEST_DELAY_MS: "250", CATALOG_SCHEDULER: "off", CATALOG_CONTACT: "https://example.test/bot", CATALOG_DB: "/data/c.db" }, "/app");
    expect(c).toMatchObject({ port: 5000, refreshMs: 3_600_000, requestDelayMs: 250, schedule: false, userAgent: "FloorfableCatalogBot/0.1 (+https://example.test/bot)" });
    expect(c.databasePath.replace(/\\/g, "/")).toMatch(/\/data\/c\.db$/);
  });

  it("won't listen to other computers without a token", () => {
    expect(() => loadConfig({ CATALOG_HOST: "0.0.0.0" })).toThrow(/CATALOG_API_TOKEN/);
    expect(loadConfig({ CATALOG_HOST: "0.0.0.0", CATALOG_API_TOKEN: "x" }).host).toBe("0.0.0.0");
    expect(loadConfig({ CATALOG_HOST: "localhost" }).token).toBeNull();
  });

  it("explains a setting that isn't a number", () => {
    expect(() => loadConfig({ CATALOG_PORT: "abc" })).toThrow(/CATALOG_PORT must be a number/);
    expect(() => loadConfig({ CATALOG_REQUEST_DELAY_MS: "-1" })).toThrow(/CATALOG_REQUEST_DELAY_MS/);
  });
});
