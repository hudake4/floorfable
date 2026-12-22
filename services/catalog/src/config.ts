import { env as processEnv } from "node:process";
import { fileURLToPath } from "node:url";

import { hasText } from "./has-text.ts";
import { findSetting, readNumber, requireSetting } from "./settings.ts";
import type { Env } from "./settings.ts";

export type ApiConfig = {
  databaseUrl: string;
  host: string;
  port: number;
  token: string | null;
  imageBaseUrl: string;
  cacheTtlMs: number;
  staleAfterMs: number;
};

export type StorageConfig = {
  endpoint: string | null;
  region: string;
  bucket: string;
  accessKeyId: string;
  secretAccessKey: string;
  manageBucket: boolean;
  corsOrigins: string[];
};

export type WorkerConfig = {
  databaseUrl: string;
  storage: StorageConfig;
  sourcesPath: string;
  refreshMs: number;
  retryMs: number;
  concurrency: number;
  leaseMs: number;
  requestDelayMs: number;
  imageDelayMs: number;
  mirrorUnconfirmed: boolean;
  rugHeightCm: number | null;
  userAgent: string;
};

const LOOPBACK = new Set(["127.0.0.1", "localhost", "::1"]);
const SECOND_MS = 1000;
const MINUTE_MS = 60 * SECOND_MS;
const HOUR_MS = 60 * MINUTE_MS;

export function isLoopback(host: string): boolean {
  return LOOPBACK.has(host);
}

export function loadDatabaseUrl(env: Env = processEnv): string {
  return requireSetting(env, "DATABASE_URL");
}

export function loadApiConfig(env: Env = processEnv): ApiConfig {
  const host = findSetting(env, "CATALOG_HOST") ?? "127.0.0.1";
  const token = findSetting(env, "CATALOG_API_TOKEN");
  if (!isLoopback(host) && token === null) {
    throw new Error(
      `CATALOG_HOST is ${host}, which other computers can reach. Set CATALOG_API_TOKEN so that only our own app can ask for data.`,
    );
  }
  return {
    databaseUrl: loadDatabaseUrl(env),
    host,
    port: readNumber(env, "CATALOG_PORT", { fallback: 4100, min: 0 }),
    token,
    imageBaseUrl: requireSetting(env, "S3_PUBLIC_URL").replace(/\/+$/u, ""),
    cacheTtlMs: readNumber(env, "CATALOG_CACHE_SECONDS", { fallback: 120, min: 0, max: 300 }) * SECOND_MS,
    staleAfterMs: readNumber(env, "CATALOG_STALE_HOURS", { fallback: 24, min: 1 }) * HOUR_MS,
  };
}

export function loadWorkerConfig(env: Env = processEnv): WorkerConfig {
  const rugHeight = readNumber(env, "CATALOG_RUG_HEIGHT_CM", { fallback: 0, min: 0, max: 10 });
  return {
    databaseUrl: loadDatabaseUrl(env),
    storage: loadStorageConfig(env),
    sourcesPath: findSetting(env, "CATALOG_SOURCES") ?? fileURLToPath(new URL("../sources.json", import.meta.url)),
    refreshMs: readNumber(env, "CATALOG_REFRESH_HOURS", { fallback: 6, min: 0.01 }) * HOUR_MS,
    retryMs: readNumber(env, "CATALOG_RETRY_MINUTES", { fallback: 30, min: 0.01 }) * MINUTE_MS,
    concurrency: Math.floor(readNumber(env, "CATALOG_CONCURRENCY", { fallback: 3, min: 1, max: 20 })),
    leaseMs: readNumber(env, "CATALOG_LEASE_SECONDS", { fallback: 120, min: 5 }) * SECOND_MS,
    requestDelayMs: readNumber(env, "CATALOG_REQUEST_DELAY_MS", { fallback: 1000, min: 0 }),
    imageDelayMs: readNumber(env, "CATALOG_IMAGE_DELAY_MS", { fallback: 250, min: 0 }),
    mirrorUnconfirmed: findSetting(env, "CATALOG_MIRROR_UNCONFIRMED") === "true",
    rugHeightCm: rugHeight > 0 ? rugHeight : null,
    userAgent: userAgentFor(findSetting(env, "CATALOG_CONTACT")?.trim()),
  };
}

function loadStorageConfig(env: Env): StorageConfig {
  const origins = findSetting(env, "S3_CORS_ORIGINS") ?? "*";
  return {
    endpoint: findSetting(env, "S3_ENDPOINT"),
    region: findSetting(env, "S3_REGION") ?? "us-east-1",
    bucket: requireSetting(env, "S3_BUCKET"),
    accessKeyId: requireSetting(env, "S3_ACCESS_KEY_ID"),
    secretAccessKey: requireSetting(env, "S3_SECRET_ACCESS_KEY"),
    manageBucket: findSetting(env, "S3_MANAGE_BUCKET") === "true",
    corsOrigins: origins.split(",").map((origin) => origin.trim()),
  };
}

function userAgentFor(contact: string | undefined): string {
  return `FloorfableCatalogBot/0.2${hasText(contact) ? ` (+${contact})` : ""}`;
}
