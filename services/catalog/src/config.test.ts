import { expect, it } from "vitest";

import { loadApiConfig, loadWorkerConfig } from "./config.ts";

const api = { DATABASE_URL: "postgres://db/catalog", S3_PUBLIC_URL: "https://pictures.test/catalog/" };
const worker = {
  DATABASE_URL: "postgres://db/catalog",
  S3_BUCKET: "catalog",
  S3_ACCESS_KEY_ID: "id",
  S3_SECRET_ACCESS_KEY: "secret",
};

it("has sensible defaults", () => {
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

it("says what is missing", () => {
  expect(() => loadApiConfig({})).toThrow(/DATABASE_URL isn't set/u);
  expect(() => loadWorkerConfig({ ...worker, S3_BUCKET: "" })).toThrow(/S3_BUCKET isn't set/u);
});

it("takes its settings from the environment", () => {
  const env = {
    ...worker,
    CATALOG_REFRESH_HOURS: "1",
    CATALOG_RUG_HEIGHT_CM: "1",
    CATALOG_CONTACT: "https://example.test/bot",
  };
  expect(loadWorkerConfig(env)).toMatchObject({
    refreshMs: 3_600_000,
    rugHeightCm: 1,
    userAgent: "FloorfableCatalogBot/0.2 (+https://example.test/bot)",
  });
});

it("won't listen to other computers without a token", () => {
  expect(() => loadApiConfig({ ...api, CATALOG_HOST: "0.0.0.0" })).toThrow(/CATALOG_API_TOKEN/u);
  const { host } = loadApiConfig({ ...api, CATALOG_HOST: "0.0.0.0", CATALOG_API_TOKEN: "x" });
  expect(host).toBe("0.0.0.0");
});

it("explains a number that isn't right, and keeps answers fresher than five minutes", () => {
  expect(() => loadApiConfig({ ...api, CATALOG_PORT: "abc" })).toThrow(/CATALOG_PORT must be a number/u);
  expect(() => loadApiConfig({ ...api, CATALOG_CACHE_SECONDS: "301" })).toThrow(/at most 300/u);
});
