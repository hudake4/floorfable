import { createHash, timingSafeEqual } from "node:crypto";
import { z } from "zod";
import type { Source } from "./config.ts";
import type { CatalogDb, ProductQuery, StoredProduct } from "./db.ts";
import type { Scheduler } from "./scheduler.ts";
import { CATEGORIES, GROUP_LABELS, categoryBySlug } from "./taxonomy.ts";
import type { Group } from "./types.ts";

/**
 * The service's internal API. It answers from the saved catalog only; nothing a caller does makes it visit a store,
 * except asking for a refresh, which is lined up in the background.
 */

const MAX_LIMIT = 100;
const CACHE_ENTRIES = 500;

class ApiError extends Error {
  readonly status: number;

  constructor(status: number, message: string) {
    super(message);
    this.status = status;
  }
}

// ---- Query strings ----

const flag = z.enum(["true", "false", "1", "0"]).transform((v) => v === "true" || v === "1");
const amount = z.string().regex(/^\d+(\.\d+)?$/, "Use a positive number").transform(Number);
const whole = z.string().regex(/^\d+$/, "Use a whole number").transform(Number);
const list = z
  .string()
  .transform((v) => v.split(",").map((s) => s.trim()).filter(Boolean))
  .pipe(z.array(z.string()).max(50));

const listSchema = z
  .object({
    category: list,
    group: list,
    source: list,
    q: z.string().max(100),
    minPrice: amount,
    maxPrice: amount,
    maxWidth: amount,
    maxDepth: amount,
    maxHeight: amount,
    inStock: flag,
    hasDimensions: flag,
    currency: z.string().length(3).transform((v) => v.toUpperCase()),
    sort: z.enum(["newest", "price_asc", "price_desc", "name"]),
    limit: whole.pipe(z.number().int().min(1).max(MAX_LIMIT)),
    offset: whole,
  })
  .partial()
  .strict();

const refreshSchema = z.object({ source: z.string().optional() }).strict();

function parseQuery(url: URL, knownSources: Set<string>): ProductQuery {
  const parsed = listSchema.safeParse(Object.fromEntries(url.searchParams));
  if (!parsed.success) {
    const problems = parsed.error.issues.map((issue) => (issue.code === "unrecognized_keys" ? `Unknown option: ${issue.keys.join(", ")}` : `${issue.path.join(".")}: ${issue.message}`));
    throw new ApiError(400, problems.join("; "));
  }
  const q = parsed.data;

  const unknownGroups = (q.group ?? []).filter((g) => !(g in GROUP_LABELS));
  if (unknownGroups.length) throw new ApiError(400, `Unknown group: ${unknownGroups.join(", ")}. Choose from ${Object.keys(GROUP_LABELS).join(", ")}.`);
  const unknownCategories = (q.category ?? []).filter((c) => !categoryBySlug(c));
  if (unknownCategories.length) throw new ApiError(400, `Unknown category: ${unknownCategories.join(", ")}. See /v1/categories.`);
  const unknownSources = (q.source ?? []).filter((s) => !knownSources.has(s));
  if (unknownSources.length) throw new ApiError(400, `Unknown source: ${unknownSources.join(", ")}. See /v1/sources.`);

  // A group stands for its categories. Asking for both narrows to categories that are in the group.
  let categories = q.category;
  if (q.group) {
    const inGroups = CATEGORIES.filter((c) => (q.group as string[]).includes(c.group)).map((c) => c.slug);
    categories = categories ? categories.filter((c) => inGroups.includes(c)) : inGroups;
  }

  const cents = (value: number | undefined) => (value === undefined ? undefined : Math.round(value * 100));
  return {
    categories,
    sources: q.source,
    search: q.q,
    currency: q.currency,
    minPriceCents: cents(q.minPrice),
    maxPriceCents: cents(q.maxPrice),
    maxWidthCm: q.maxWidth,
    maxDepthCm: q.maxDepth,
    maxHeightCm: q.maxHeight,
    inStock: q.inStock,
    hasDimensions: q.hasDimensions,
    sort: q.sort,
    limit: q.limit ?? 24,
    offset: q.offset ?? 0,
  };
}

// ---- What callers see ----

const dollars = (cents: number | null) => (cents === null ? null : cents / 100);

export function presentProduct(p: StoredProduct) {
  const category = categoryBySlug(p.category);
  const { widthCm, depthCm, heightCm } = p.dimensions;
  const sized = widthCm !== null || depthCm !== null || heightCm !== null;
  return {
    id: p.id,
    source: p.source,
    url: p.url,
    title: p.title,
    brand: p.brand,
    description: p.description,
    category: category ? { slug: category.slug, label: category.label, group: category.group } : { slug: p.category, label: p.category, group: null },
    price:
      p.priceCents === null
        ? null
        : { amount: dollars(p.priceCents), max: dollars(p.priceMaxCents), compareAt: dollars(p.compareAtCents), currency: p.currency },
    dimensions: sized ? { widthCm, depthCm, heightCm, source: p.dimensionsSource } : null,
    inStock: p.inStock,
    images: p.images,
    variants: p.variants.map((v) => ({ title: v.title, sku: v.sku, price: dollars(v.priceCents), inStock: v.inStock })),
    firstSeenAt: p.firstSeenAt,
    updatedAt: p.updatedAt,
  };
}

// ---- The handler ----

export interface ApiOptions {
  db: CatalogDb;
  sources: Source[];
  scheduler: Scheduler | null;
  /** Callers must send this as a bearer token. Null means anyone who can reach the service may use it. */
  token: string | null;
  /** The service listens only on this computer. Browsers visiting other websites are turned away. */
  loopbackOnly: boolean;
  now?: () => Date;
}

const digest = (text: string) => createHash("sha256").update(text).digest();

function json(body: unknown, status = 200, headers: Record<string, string> = {}): Response {
  return new Response(JSON.stringify(body), { status, headers: { "content-type": "application/json; charset=utf-8", ...headers } });
}

const fail = (status: number, error: string, headers: Record<string, string> = {}) => json({ error }, status, headers);

const LOOPBACK_HOSTS = new Set(["localhost", "127.0.0.1", "[::1]"]);

export function createApi(options: ApiOptions): (request: Request) => Promise<Response> {
  const { db, sources, scheduler, token, loopbackOnly } = options;
  const now = options.now ?? (() => new Date());
  const knownSources = new Set(sources.map((s) => s.id));
  const expected = token ? digest(token) : null;

  // Answers worth keeping, valid until the products next change.
  const cache = new Map<string, { generation: number; body: string; etag: string }>();

  /** Sends a saved answer, or makes and saves one, with an ETag so callers can ask "has it changed?" cheaply. */
  function cached(request: Request, key: string, make: () => unknown): Response {
    let entry = cache.get(key);
    if (!entry || entry.generation !== db.generation) {
      const body = JSON.stringify(make());
      entry = { generation: db.generation, body, etag: `W/"${createHash("sha1").update(body).digest("hex").slice(0, 20)}"` };
      cache.delete(key);
      cache.set(key, entry);
      if (cache.size > CACHE_ENTRIES) cache.delete(cache.keys().next().value!);
    }
    const headers = { etag: entry.etag, "cache-control": "private, no-cache" };
    if (request.headers.get("if-none-match")?.split(",").map((t) => t.trim()).includes(entry.etag)) return new Response(null, { status: 304, headers });
    return new Response(entry.body, { status: 200, headers: { "content-type": "application/json; charset=utf-8", ...headers } });
  }

  function categories() {
    const counts = db.categoryCounts();
    return {
      categories: CATEGORIES.map((c) => ({ ...c, count: counts.get(c.slug) ?? 0 })),
      groups: (Object.keys(GROUP_LABELS) as Group[]).map((group) => ({
        slug: group,
        label: GROUP_LABELS[group],
        count: CATEGORIES.filter((c) => c.group === group).reduce((sum, c) => sum + (counts.get(c.slug) ?? 0), 0),
      })),
    };
  }

  function sourceList() {
    const counts = db.sourceCounts();
    const status = scheduler?.status();
    return {
      sources: sources.map((source) => {
        const last = db.lastRun(source.id);
        return {
          id: source.id,
          name: source.name,
          type: source.type,
          baseUrl: source.baseUrl,
          enabled: source.enabled,
          productCount: counts.get(source.id) ?? 0,
          running: status?.running === source.id,
          queued: status?.queued.includes(source.id) ?? false,
          nextRunAt: scheduler?.nextRunAt(source) ?? null,
          lastSuccessAt: db.lastSuccess(source.id)?.finishedAt ?? null,
          lastRun: last && { startedAt: last.startedAt, finishedAt: last.finishedAt, status: last.status, seen: last.seen, saved: last.saved, skipped: last.skipped, deactivated: last.deactivated, sized: last.sized, error: last.error },
        };
      }),
    };
  }

  async function route(request: Request): Promise<Response> {
    const url = new URL(request.url);
    const path = url.pathname.replace(/\/+$/, "") || "/";
    const method = request.method;

    if (path === "/health") {
      if (method !== "GET") throw new ApiError(405, "Use GET.");
      return json({ ok: true, products: db.productCount(), lastRefresh: db.lastRefresh(), time: now().toISOString() });
    }

    if (!path.startsWith("/v1/")) throw new ApiError(404, "Not found.");

    if (loopbackOnly) {
      // Pages on other websites can make a visitor's browser call this computer. Refuse anything that says it came from one.
      const site = request.headers.get("sec-fetch-site");
      if (site && site !== "none") throw new ApiError(403, "This service is for our own servers, not for browsers.");
      const host = (request.headers.get("host") ?? "").replace(/:\d+$/, "").toLowerCase();
      if (host && !LOOPBACK_HOSTS.has(host)) throw new ApiError(403, "Unexpected host name.");
    }
    if (expected) {
      const given = /^Bearer\s+(.+)$/i.exec(request.headers.get("authorization") ?? "")?.[1];
      if (!given || !timingSafeEqual(digest(given), expected)) throw new ApiError(401, "Send the service's token as 'Authorization: Bearer <token>'.");
    }

    if (path === "/v1/products") {
      if (method !== "GET") throw new ApiError(405, "Use GET.");
      const query = parseQuery(url, knownSources);
      return cached(request, `list?${url.searchParams.toString()}`, () => {
        const { items, total } = db.query(query);
        return { items: items.map(presentProduct), total, limit: query.limit, offset: query.offset };
      });
    }

    if (path.startsWith("/v1/products/")) {
      if (method !== "GET") throw new ApiError(405, "Use GET.");
      let id: string;
      try {
        id = decodeURIComponent(path.slice("/v1/products/".length));
      } catch {
        throw new ApiError(400, "That isn't a valid product id.");
      }
      if (!db.get(id)) throw new ApiError(404, "No such product. It may have been taken off sale.");
      return cached(request, `product:${id}`, () => ({ product: presentProduct(db.get(id)!) }));
    }

    if (path === "/v1/categories") {
      if (method !== "GET") throw new ApiError(405, "Use GET.");
      return cached(request, "categories", categories);
    }

    if (path === "/v1/sources") {
      if (method !== "GET") throw new ApiError(405, "Use GET.");
      // Run records change without the products changing, so this one is never kept.
      return json(sourceList());
    }

    if (path === "/v1/refresh") {
      if (method !== "POST") throw new ApiError(405, "Use POST.");
      if (!scheduler) throw new ApiError(409, "This service isn't reading stores. Its scheduler is switched off.");
      let body: unknown = {};
      const raw = await request.text();
      if (raw.trim()) {
        try {
          body = JSON.parse(raw);
        } catch {
          throw new ApiError(400, "The body must be JSON, such as {\"source\":\"medley\"}.");
        }
      }
      const parsed = refreshSchema.safeParse(body);
      if (!parsed.success) throw new ApiError(400, "The body may only have a \"source\".");
      const wanted = parsed.data.source ?? url.searchParams.get("source") ?? undefined;
      const source = wanted ? sources.find((s) => s.id === wanted) : undefined;
      if (wanted && !source) throw new ApiError(404, `No source called ${wanted}.`);
      if (source && !source.enabled) throw new ApiError(409, `${source.name} is switched off in the list of stores.`);
      const queued = scheduler.refresh(wanted);
      return json({ queued, status: scheduler.status() }, 202);
    }

    throw new ApiError(404, "Not found.");
  }

  return async (request) => {
    try {
      return await route(request);
    } catch (error) {
      if (error instanceof ApiError) return fail(error.status, error.message, error.status === 401 ? { "www-authenticate": "Bearer" } : {});
      console.error(error);
      return fail(500, "Something went wrong. The service's log has the details.");
    }
  };
}
