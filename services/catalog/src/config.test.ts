import { fileURLToPath } from "node:url";

import { describe, expect, it } from "vitest";

import { loadApiConfig, loadSources, loadWorkerConfig, parseSources } from "./config.ts";

describe("parseSources", () => {
  it("fills in the usual settings", () => {
    const [s] = parseSources([{ id: "medley", name: "Medley", type: "shopify", baseUrl: "https://medleyhome.com" }]);
    expect(s).toMatchObject({
      enabled: true,
      currency: "USD",
      defaultUnit: "in",
      detailPages: false,
      maxDetailPages: 150,
      maxPages: 2000,
    });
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
    const sources = loadSources(fileURLToPath(new URL("../sources.json", import.meta.url)));
    expect(sources.length).toBeGreaterThan(0);
    expect(sources.some((s) => s.imageRightsConfirmed)).toBe(false);
  });

  it("names the file when it can't be read", () => {
    expect(() => loadSources("/nowhere/sources.json")).toThrow(
      /Couldn't read the list of stores at \/nowhere\/sources\.json/,
    );
  });
});

const api = { DATABASE_URL: "postgres://db/catalog", S3_PUBLIC_URL: "https://pictures.test/catalog/" };
const worker = {
  DATABASE_URL: "postgres://db/catalog",
  S3_BUCKET: "catalog",
  S3_ACCESS_KEY_ID: "id",
  S3_SECRET_ACCESS_KEY: "secret",
};

describe("settings", () => {
  it("have sensible defaults", () => {
    expect(loadApiConfig(api)).toMatchObject({
      host: "127.0.0.1",
      port: 4100,
      token: null,
      cacheTtlMs: 120_000,
      imageBaseUrl: "https://pictures.test/catalog",
    });
    expect(loadWorkerConfig(worker)).toMatchObject({
      refreshMs: 6 * 3_600_000,
      retryMs: 30 * 60_000,
      concurrency: 3,
      requestDelayMs: 1000,
      mirrorUnconfirmed: false,
      rugHeightCm: null,
      userAgent: "FloorfableCatalogBot/0.2",
    });
  });

  it("say what is missing", () => {
    expect(() => loadApiConfig({})).toThrow(/DATABASE_URL isn't set/);
    expect(() => loadWorkerConfig({ ...worker, S3_BUCKET: "" })).toThrow(/S3_BUCKET isn't set/);
  });

  it("come from the environment", () => {
    expect(
      loadWorkerConfig({
        ...worker,
        CATALOG_REFRESH_HOURS: "1",
        CATALOG_RUG_HEIGHT_CM: "1",
        CATALOG_CONTACT: "https://example.test/bot",
      }),
    ).toMatchObject({
      refreshMs: 3_600_000,
      rugHeightCm: 1,
      userAgent: "FloorfableCatalogBot/0.2 (+https://example.test/bot)",
    });
  });

  it("won't listen to other computers without a token", () => {
    expect(() => loadApiConfig({ ...api, CATALOG_HOST: "0.0.0.0" })).toThrow(/CATALOG_API_TOKEN/);
    expect(loadApiConfig({ ...api, CATALOG_HOST: "0.0.0.0", CATALOG_API_TOKEN: "x" }).host).toBe("0.0.0.0");
  });

  it("explain a number that isn't right, and keep answers fresher than five minutes", () => {
    expect(() => loadApiConfig({ ...api, CATALOG_PORT: "abc" })).toThrow(/CATALOG_PORT must be a number/);
    expect(() => loadApiConfig({ ...api, CATALOG_CACHE_SECONDS: "301" })).toThrow(/at most 300/);
  });
});
