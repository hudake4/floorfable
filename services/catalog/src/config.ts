import { readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";

import { z } from "zod";

import { message } from "./types.ts";

/** One store to read. The file that lists them is `sources.json`, at the root of the service. */
export const sourceSchema = z
  .object({
    id: z.string().regex(/^[a-z0-9][a-z0-9-]*$/, "Use lower-case letters, numbers and dashes"),
    name: z.string().min(1),
    /** "shopify" reads the store's public product list. "sitemap" reads the product pages named in its sitemap. */
    type: z.enum(["shopify", "sitemap"]),
    baseUrl: z.url().refine((url) => /^https?:$/.test(new URL(url).protocol), "Use an http or https address"),
    /** Off, the store isn't read and its products leave the listings. Homes that use them still open. */
    enabled: z.boolean().default(true),
    /** Someone has checked that we may keep copies of this store's pictures. robots.txt doesn't answer that. */
    imageRightsConfirmed: z.boolean().default(false),
    currency: z.string().length(3).default("USD"),
    /** The unit to assume for a size that doesn't say. */
    defaultUnit: z.enum(["in", "cm"]).default("in"),
    /** Open each product's own page to find sizes the listing doesn't have. Slower: one request per product. */
    detailPages: z.boolean().default(false),
    /** The most product pages to open per run, so a big store fills in over several runs instead of one long one. */
    maxDetailPages: z.number().int().min(0).max(5000).default(150),
    /** Sitemap sources only. Defaults to `/sitemap.xml`. */
    sitemaps: z.array(z.url()).optional(),
    /** Sitemap sources only: a regular expression that product addresses match. Defaults to `/products?/`. */
    productUrlPattern: z
      .string()
      .refine((pattern) => {
        try {
          new RegExp(pattern);
          return true;
        } catch {
          return false;
        }
      }, "Not a valid regular expression")
      .optional(),
    /** Sitemap sources only: the most product pages to read in a run. */
    maxPages: z.number().int().min(1).max(50_000).default(2000),
  })
  .strict();

export type Source = z.infer<typeof sourceSchema>;

export function parseSources(json: unknown): Source[] {
  const sources = z.array(sourceSchema).parse(json);
  const ids = new Set<string>();
  for (const { id } of sources) {
    if (ids.has(id)) {
      throw new Error(`Two stores share the id "${id}". Each needs its own.`);
    }
    ids.add(id);
  }
  return sources;
}

export function loadSources(file: string): Source[] {
  let json: unknown;
  try {
    json = JSON.parse(readFileSync(file, "utf8"));
  } catch (error) {
    throw new Error(`Couldn't read the list of stores at ${file}: ${message(error)}`, { cause: error });
  }
  try {
    return parseSources(json);
  } catch (error) {
    if (error instanceof z.ZodError)
      throw new Error(`${file} isn't right:\n${z.prettifyError(error)}`, { cause: error });
    throw error;
  }
}

type Env = Record<string, string | undefined>;

const LOOPBACK = new Set(["127.0.0.1", "localhost", "::1"]);
export const isLoopback = (host: string) => LOOPBACK.has(host);

function required(env: Env, name: string): string {
  const value = env[name];
  if (!value) {
    throw new Error(`${name} isn't set. See .env.example.`);
  }
  return value;
}

function number(env: Env, name: string, fallback: number, min: number, max = Infinity): number {
  const raw = env[name];
  if (raw === undefined || raw === "") {
    return fallback;
  }
  const value = Number(raw);
  if (!Number.isFinite(value) || value < min || value > max) {
    throw new Error(
      `${name} must be a number of at least ${min}${max === Infinity ? "" : ` and at most ${max}`}, not "${raw}".`,
    );
  }
  return value;
}

export const loadDatabaseUrl = (env: Env = process.env) => required(env, "DATABASE_URL");

export type ApiConfig = {
  databaseUrl: string;
  host: string;
  port: number;
  /** Callers must send this as a bearer token. Required unless the service only listens on this computer. */
  token: string | null;
  /** Where browsers and the 3D view load pictures from: the bucket's public address. */
  imageBaseUrl: string;
  cacheTtlMs: number;
  /** With no successful run in this long, ingestion counts as stale. */
  staleAfterMs: number;
};

export function loadApiConfig(env: Env = process.env): ApiConfig {
  const host = env.CATALOG_HOST || "127.0.0.1";
  const token = env.CATALOG_API_TOKEN || null;
  if (!isLoopback(host) && !token) {
    throw new Error(
      `CATALOG_HOST is ${host}, which other computers can reach. Set CATALOG_API_TOKEN so that only our own app can ask for data.`,
    );
  }
  return {
    databaseUrl: loadDatabaseUrl(env),
    host,
    port: number(env, "CATALOG_PORT", 4100, 0),
    token,
    imageBaseUrl: required(env, "S3_PUBLIC_URL").replace(/\/+$/, ""),
    cacheTtlMs: number(env, "CATALOG_CACHE_SECONDS", 120, 0, 300) * 1000,
    staleAfterMs: number(env, "CATALOG_STALE_HOURS", 24, 1) * 3_600_000,
  };
}

export type StorageConfig = {
  endpoint: string | undefined;
  region: string;
  bucket: string;
  accessKeyId: string;
  secretAccessKey: string;
  /** Set the bucket up on start: create it, let anyone read the pictures and allow other sites to load them. */
  manageBucket: boolean;
  /** Sites whose pages may load pictures into a 3D view. */
  corsOrigins: string[];
};

export type WorkerConfig = {
  databaseUrl: string;
  storage: StorageConfig;
  sourcesPath: string;
  refreshMs: number;
  /** How soon to try a store again after a run that didn't finish. Doubles each time it keeps failing. */
  retryMs: number;
  /** How many stores to read at once. Each store is only ever read by one worker. */
  concurrency: number;
  leaseMs: number;
  /** Least time between two requests to the same store, and between two pictures from the same host. */
  requestDelayMs: number;
  imageDelayMs: number;
  /** Mirror pictures from stores whose `imageRightsConfirmed` isn't set. For development only. */
  mirrorUnconfirmed: boolean;
  rugHeightCm: number | null;
  userAgent: string;
};

export function loadWorkerConfig(env: Env = process.env): WorkerConfig {
  // Who we are to the stores. Contact details are only added if someone chose to set them.
  const contact = env.CATALOG_CONTACT?.trim();
  const rugHeight = number(env, "CATALOG_RUG_HEIGHT_CM", 0, 0, 10);
  return {
    databaseUrl: loadDatabaseUrl(env),
    storage: {
      endpoint: env.S3_ENDPOINT || undefined,
      region: env.S3_REGION || "us-east-1",
      bucket: required(env, "S3_BUCKET"),
      accessKeyId: required(env, "S3_ACCESS_KEY_ID"),
      secretAccessKey: required(env, "S3_SECRET_ACCESS_KEY"),
      manageBucket: env.S3_MANAGE_BUCKET === "true",
      corsOrigins: (env.S3_CORS_ORIGINS || "*").split(",").map((origin) => origin.trim()),
    },
    sourcesPath: env.CATALOG_SOURCES || fileURLToPath(new URL("../sources.json", import.meta.url)),
    refreshMs: number(env, "CATALOG_REFRESH_HOURS", 6, 0.01) * 3_600_000,
    retryMs: number(env, "CATALOG_RETRY_MINUTES", 30, 0.01) * 60_000,
    concurrency: Math.floor(number(env, "CATALOG_CONCURRENCY", 3, 1, 20)),
    leaseMs: number(env, "CATALOG_LEASE_SECONDS", 120, 5) * 1000,
    requestDelayMs: number(env, "CATALOG_REQUEST_DELAY_MS", 1000, 0),
    imageDelayMs: number(env, "CATALOG_IMAGE_DELAY_MS", 250, 0),
    mirrorUnconfirmed: env.CATALOG_MIRROR_UNCONFIRMED === "true",
    rugHeightCm: rugHeight > 0 ? rugHeight : null,
    userAgent: `FloorfableCatalogBot/0.2${contact ? ` (+${contact})` : ""}`,
  };
}
