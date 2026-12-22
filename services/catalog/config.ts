import { readFileSync } from "node:fs";
import path from "node:path";
import { z } from "zod";

/** One store to read. The file that lists them is `sources.json`, next to this one. */
export const sourceSchema = z
  .object({
    id: z.string().regex(/^[a-z0-9][a-z0-9-]*$/, "Use lower-case letters, numbers and dashes"),
    name: z.string().min(1),
    /** "shopify" reads the store's public product list. "sitemap" reads the product pages named in its sitemap. */
    type: z.enum(["shopify", "sitemap"]),
    baseUrl: z.url().refine((url) => /^https?:$/.test(new URL(url).protocol), "Use an http or https address"),
    enabled: z.boolean().default(true),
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
    if (ids.has(id)) throw new Error(`Two stores share the id "${id}". Each needs its own.`);
    ids.add(id);
  }
  return sources;
}

export function loadSources(file: string): Source[] {
  let json: unknown;
  try {
    json = JSON.parse(readFileSync(file, "utf8"));
  } catch (error) {
    throw new Error(`Couldn't read the list of stores at ${file}: ${error instanceof Error ? error.message : error}`);
  }
  try {
    return parseSources(json);
  } catch (error) {
    if (error instanceof z.ZodError) throw new Error(`${file} isn't right:\n${z.prettifyError(error)}`);
    throw error;
  }
}

export interface Config {
  databasePath: string;
  sourcesPath: string;
  host: string;
  port: number;
  /** Callers must send this as a bearer token. Required unless the service only listens on this computer. */
  token: string | null;
  refreshMs: number;
  /** How soon to try a store again after a run that didn't finish. */
  retryMs: number;
  /** Least time between two requests to the same store. */
  requestDelayMs: number;
  userAgent: string;
  /** Whether this process reads stores in the background. Off, it only serves what is already saved. */
  schedule: boolean;
}

type Env = Record<string, string | undefined>;

const LOOPBACK = new Set(["127.0.0.1", "localhost", "::1"]);
export const isLoopback = (host: string) => LOOPBACK.has(host);

function number(env: Env, name: string, fallback: number, min: number): number {
  const raw = env[name];
  if (raw === undefined || raw === "") return fallback;
  const value = Number(raw);
  if (!Number.isFinite(value) || value < min) throw new Error(`${name} must be a number of at least ${min}, not "${raw}".`);
  return value;
}

export function loadConfig(env: Env = process.env, cwd = process.cwd()): Config {
  const host = env.CATALOG_HOST || "127.0.0.1";
  const token = env.CATALOG_API_TOKEN || null;
  if (!isLoopback(host) && !token) {
    throw new Error(`CATALOG_HOST is ${host}, which other computers can reach. Set CATALOG_API_TOKEN so that only our own app can ask for data.`);
  }
  // Who we are to the stores. Contact details are only added if someone chose to set them.
  const contact = env.CATALOG_CONTACT?.trim();
  return {
    databasePath: path.resolve(cwd, env.CATALOG_DB || path.join(".cache", "catalog", "catalog.db")),
    sourcesPath: path.resolve(cwd, env.CATALOG_SOURCES || path.join("services", "catalog", "sources.json")),
    host,
    port: number(env, "CATALOG_PORT", 4100, 0),
    token,
    refreshMs: number(env, "CATALOG_REFRESH_HOURS", 6, 0.01) * 3_600_000,
    retryMs: number(env, "CATALOG_RETRY_MINUTES", 30, 0.01) * 60_000,
    requestDelayMs: number(env, "CATALOG_REQUEST_DELAY_MS", 1000, 0),
    userAgent: `FloorfableCatalogBot/0.1${contact ? ` (+${contact})` : ""}`,
    schedule: env.CATALOG_SCHEDULER !== "off",
  };
}
