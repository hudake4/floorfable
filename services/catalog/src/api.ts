import { createHash, timingSafeEqual } from "node:crypto";

import { z } from "zod";

import type { CachedAnswer, ResponseCache } from "./cache.ts";
import { DEFAULT_LIMIT, listQuerySchema } from "./contract.ts";
import type { Categories, ListedProduct, Product, ProductList, Sources } from "./contract.ts";
import type { Logger } from "./log.ts";
import type { FoundProduct, ProductQuery, ReadStore, StoredProduct } from "./read-store.ts";
import { CATEGORIES, GROUP_LABELS, categoryBySlug } from "./taxonomy.ts";
import { message, ROOMS } from "./types.ts";
import type { Group, PublishedVariant, Room } from "./types.ts";

/**
 * The service's internal API. It holds no state of its own and answers from the published catalog only. Nothing a
 * caller does makes it visit a store; asking for a refresh leaves a note for the workers.
 */

class ApiError extends Error {
  readonly status: number;

  constructor(status: number, text: string) {
    super(text);
    this.status = status;
  }
}

// ---- Query strings ----

function parseQuery(url: URL): ProductQuery {
  const names = [...url.searchParams.keys()];
  const repeated = names.find((name, i) => names.indexOf(name) !== i);
  if (repeated) {
    throw new ApiError(400, `${repeated} is given twice. Separate several values with commas.`);
  }
  const parsed = listQuerySchema.safeParse(Object.fromEntries(url.searchParams));
  if (!parsed.success) {
    const problems = parsed.error.issues.map((issue) =>
      issue.code === "unrecognized_keys"
        ? `Unknown option: ${issue.keys.join(", ")}`
        : `${issue.path.join(".")}: ${issue.message}`,
    );
    throw new ApiError(400, problems.join("; "));
  }
  const q = parsed.data;

  const check = (name: string, given: string[] | undefined, known: (value: string) => boolean, help: string) => {
    const unknown = (given ?? []).filter((value) => !known(value));
    if (unknown.length > 0) {
      throw new ApiError(400, `Unknown ${name}: ${unknown.join(", ")}. ${help}`);
    }
  };
  check(
    "group",
    q.group,
    (g) => Object.hasOwn(GROUP_LABELS, g),
    `Choose from ${Object.keys(GROUP_LABELS).join(", ")}.`,
  );
  check("room", q.room, (r) => ROOMS.includes(r as Room), `Choose from ${ROOMS.join(", ")}.`);
  check("category", q.category, (c) => categoryBySlug(c) !== undefined, "See /v1/categories.");

  // Groups and rooms stand for their categories. Asking for several narrows to the categories in all of them.
  const narrowed = q.category || q.group || q.room;
  const categories = CATEGORIES.filter(
    (c) =>
      (!q.category || q.category.includes(c.slug)) &&
      (!q.group || q.group.includes(c.group)) &&
      (!q.room || c.rooms.some((room) => q.room!.includes(room))),
  ).map((c) => c.slug);

  const cents = (value: number | undefined) => (value === undefined ? undefined : Math.round(value * 100));
  return {
    categories: narrowed ? categories : undefined,
    sources: q.source,
    search: q.q,
    currency: q.currency,
    minPriceCents: cents(q.minPrice),
    maxPriceCents: cents(q.maxPrice),
    maxWidthCm: q.maxWidth,
    maxDepthCm: q.maxDepth,
    maxHeightCm: q.maxHeight,
    inStock: q.inStock,
    sort: q.sort ?? (q.q ? "relevance" : "newest"),
    limit: q.limit ?? DEFAULT_LIMIT,
    offset: q.offset ?? 0,
  };
}

/** One key for every way of asking the same thing: `a=1&b=2`, `b=2&a=1` and `a=1&b=2&offset=0`. */
export const cacheKey = (query: ProductQuery) =>
  JSON.stringify(
    Object.entries(query)
      .filter(([, value]) => value !== undefined)
      .sort(([a], [b]) => (a < b ? -1 : 1)),
  );

// ---- What callers see ----

const major = (cents: number | null) => (cents === null ? null : cents / 100);
const metres = (cm: number) => Math.round(cm * 100) / 10_000;

/** The one place where our width, depth and height in centimetres become the scene's x, z and y in metres. */
export const toSceneSize = ({
  widthCm,
  depthCm,
  heightCm,
}: Pick<PublishedVariant, "widthCm" | "depthCm" | "heightCm">) => ({
  x: metres(widthCm),
  y: metres(heightCm),
  z: metres(depthCm),
});

export function presentProduct(p: StoredProduct, imageBaseUrl: string): Product {
  const { published } = p;
  const category = categoryBySlug(published.category);
  return {
    id: p.id,
    source: p.source,
    status: p.listed ? "available" : "delisted",
    url: published.url,
    title: published.title,
    brand: published.brand,
    description: published.description,
    category: category
      ? { slug: category.slug, label: category.label, group: category.group, rooms: [...category.rooms] }
      : { slug: published.category, label: published.category, group: "other", rooms: ["other"] },
    images: published.images.map((i) => ({
      url: `${imageBaseUrl}/${i.key}`,
      thumbnailUrl: `${imageBaseUrl}/${i.thumbnailKey}`,
      widthPx: i.widthPx,
      heightPx: i.heightPx,
    })),
    variants: published.variants.map((v) => ({
      id: v.id,
      title: v.title,
      sku: v.sku,
      price: major(v.priceCents),
      compareAtPrice: major(v.compareAtCents),
      currency: v.currency,
      inStock: p.listed && v.active && v.inStock,
      discontinued: !p.listed || !v.active,
      dimensions: { widthCm: v.widthCm, depthCm: v.depthCm, heightCm: v.heightCm, heightIsNominal: v.heightNominal },
      sceneSize: toSceneSize(v),
    })),
    firstSeenAt: p.firstSeenAt.toISOString(),
    updatedAt: p.updatedAt.toISOString(),
  };
}

function presentFound(p: FoundProduct, imageBaseUrl: string): ListedProduct {
  const product = presentProduct(p, imageBaseUrl);
  const matching = new Set(p.matchingVariantIds);
  // Prices in different currencies can't be put in one range, so the first option's currency decides.
  const priced = product.variants.filter((v) => matching.has(v.id) && v.price !== null);
  const currency = priced[0]?.currency;
  const prices = priced.filter((v) => v.currency === currency).map((v) => v.price!);
  return {
    ...product,
    variants: product.variants.filter((v) => !v.discontinued),
    price: currency ? { min: Math.min(...prices), max: Math.max(...prices), currency } : null,
    matchingVariantIds: p.matchingVariantIds,
  };
}

// ---- The handler ----

export type ApiOptions = {
  store: ReadStore;
  cache: ResponseCache;
  cacheTtlMs: number;
  staleAfterMs: number;
  imageBaseUrl: string;
  /** Callers must send this as a bearer token. Null means anyone who can reach the service may use it. */
  token: string | null;
  /** The service listens only on this computer. Browsers visiting other websites are turned away. */
  loopbackOnly: boolean;
  log: Logger;
  now?: () => number;
};

const digest = (text: string) => createHash("sha256").update(text).digest();

function json(body: unknown, status = 200, headers: Record<string, string> = {}): Response {
  return new Response(JSON.stringify(body), {
    status,
    headers: { "content-type": "application/json; charset=utf-8", "cache-control": "no-store", ...headers },
  });
}

const LOOPBACK_HOSTS = new Set(["localhost", "127.0.0.1", "[::1]"]);
const iso = (date: Date | string | null) => (date === null ? null : new Date(date).toISOString());

export function createApi(options: ApiOptions): (request: Request) => Promise<Response> {
  const { store, cache, cacheTtlMs, staleAfterMs, imageBaseUrl, token, loopbackOnly, log } = options;
  const now = options.now ?? Date.now;
  const expected = token ? digest(token) : null;
  /** Answers being made right now, so that many callers asking the same thing at once cost one query. */
  const making = new Map<string, Promise<CachedAnswer>>();

  async function answerFor(key: string, make: () => Promise<unknown>): Promise<CachedAnswer> {
    // A cache that is down makes us slower, not broken.
    const kept = await cache.get(key).catch(() => null);
    if (kept) {
      return kept;
    }
    let pending = making.get(key);
    if (!pending) {
      pending = (async () => {
        const madeAt = now();
        const body = JSON.stringify(await make());
        const answer = {
          body,
          etag: `W/"${createHash("sha256").update(body).digest("base64url").slice(0, 27)}"`,
          madeAt,
        };
        await cache.set(key, answer, cacheTtlMs).catch(() => {});
        return answer;
      })().finally(() => making.delete(key));
      making.set(key, pending);
    }
    return pending;
  }

  /** Sends a kept answer, or makes and keeps one, with an ETag so callers can ask "has it changed?" cheaply. */
  async function cached(request: Request, key: string, make: () => Promise<unknown>): Promise<Response> {
    const { body, etag, madeAt } = await answerFor(key, make);
    const headers = {
      etag,
      // "private" because answers need a token. Age counts the time spent in our cache towards the caller's two minutes.
      "cache-control": "private, max-age=120, stale-while-revalidate=300",
      age: String(Math.max(0, Math.floor((now() - madeAt) / 1000))),
    };
    const known = request.headers
      .get("if-none-match")
      ?.split(",")
      .map((tag) => tag.trim());
    if (known?.includes(etag) || known?.includes("*")) {
      return new Response(null, { status: 304, headers });
    }
    return new Response(body, {
      status: 200,
      headers: { "content-type": "application/json; charset=utf-8", ...headers },
    });
  }

  async function listProducts(query: ProductQuery): Promise<ProductList> {
    const { items, total } = await store.query(query);
    return { items: items.map((p) => presentFound(p, imageBaseUrl)), total, limit: query.limit, offset: query.offset };
  }

  async function categories(): Promise<Categories> {
    const counts = await store.categoryCounts();
    const count = (slug: string) => counts.get(slug) ?? 0;
    return {
      categories: CATEGORIES.map(({ slug, label, group, rooms }) => ({
        slug,
        label,
        group,
        rooms: [...rooms],
        count: count(slug),
      })),
      groups: (Object.keys(GROUP_LABELS) as Group[]).map((group) => ({
        slug: group,
        label: GROUP_LABELS[group],
        count: CATEGORIES.filter((c) => c.group === group).reduce((sum, c) => sum + count(c.slug), 0),
      })),
    };
  }

  async function sources(): Promise<Sources> {
    return {
      sources: (await store.sources()).map((s) => ({
        id: s.id,
        name: s.name,
        type: s.type,
        baseUrl: s.base_url,
        enabled: s.enabled,
        running: s.running,
        nextRunAt: s.enabled && !s.running ? iso(s.next_run_at) : null,
        lastSuccessAt: iso(s.last_success_at),
        lastRun: s.last_run && {
          ...s.last_run,
          startedAt: iso(s.last_run.startedAt)!,
          finishedAt: iso(s.last_run.finishedAt),
        },
        coverage: {
          published: s.states.published ?? 0,
          staged: s.states.staged ?? 0,
          archived: s.states.archived ?? 0,
          stagedBecause: s.reasons,
        },
      })),
    };
  }

  /** Three separate questions: is the process alive, can it answer, and is what it answers with fresh? */
  async function health(path: string): Promise<Response> {
    if (path === "/health/live" || path === "/health") {
      return json({ ok: true });
    }
    try {
      if (path === "/health/ready") {
        await store.ping();
        return json({ ok: true });
      }
      if (path === "/health/ingestion") {
        const enabled = (await store.sources()).filter((s) => s.enabled);
        const stale = enabled
          .filter((s) => !s.last_success_at || now() - s.last_success_at.getTime() > staleAfterMs)
          .map((s) => s.id);
        return json(
          { ok: stale.length === 0, stale, fresh: enabled.length - stale.length },
          stale.length === 0 ? 200 : 503,
        );
      }
    } catch (error) {
      log.error(`Health check failed: ${message(error)}`);
      return json({ ok: false, error: "The database can't be reached." }, 503);
    }
    throw new ApiError(404, "Not found.");
  }

  const refreshBody = z.object({ source: z.string().optional() }).strict();

  async function refresh(request: Request): Promise<Response> {
    const raw = await request.text();
    let body: unknown = {};
    if (raw.trim()) {
      try {
        body = JSON.parse(raw);
      } catch {
        throw new ApiError(400, 'The body must be JSON, such as {"source":"medley"}.');
      }
    }
    const parsed = refreshBody.safeParse(body);
    if (!parsed.success) {
      throw new ApiError(400, 'The body may only have a "source".');
    }
    const queued = await store.requestRefresh(parsed.data.source);
    if (parsed.data.source && queued.length === 0) {
      throw new ApiError(404, `No source called ${parsed.data.source} is switched on.`);
    }
    return json({ queued }, 202);
  }

  function authorize(request: Request) {
    if (loopbackOnly) {
      // Pages on other websites can make a visitor's browser call this computer. Refuse anything that says it came from one.
      const site = request.headers.get("sec-fetch-site");
      if (site && site !== "none") {
        throw new ApiError(403, "This service is for our own servers, not for browsers.");
      }
      const host = (request.headers.get("host") ?? "").replace(/:\d+$/, "").toLowerCase();
      if (host && !LOOPBACK_HOSTS.has(host)) {
        throw new ApiError(403, "Unexpected host name.");
      }
    }
    if (expected) {
      const given = /^Bearer\s+(.+)$/i.exec(request.headers.get("authorization") ?? "")?.[1];
      if (!given || !timingSafeEqual(digest(given), expected)) {
        throw new ApiError(401, "Send the service's token as 'Authorization: Bearer <token>'.");
      }
    }
  }

  async function route(request: Request): Promise<Response> {
    const url = new URL(request.url);
    const path = url.pathname.replace(/\/+$/, "") || "/";
    const allow = (method: string) => {
      if (request.method !== method && !(method === "GET" && request.method === "HEAD")) {
        throw new ApiError(405, `Use ${method}.`);
      }
    };

    if (path === "/health" || path.startsWith("/health/")) {
      allow("GET");
      return health(path);
    }
    if (!path.startsWith("/v1/")) {
      throw new ApiError(404, "Not found.");
    }
    authorize(request);

    if (path === "/v1/products") {
      allow("GET");
      const query = parseQuery(url);
      return cached(request, `products:${cacheKey(query)}`, async () => listProducts(query));
    }
    if (path.startsWith("/v1/products/")) {
      allow("GET");
      let id: string;
      try {
        id = decodeURIComponent(path.slice("/v1/products/".length));
      } catch {
        throw new ApiError(400, "That isn't a valid product id.");
      }
      if (id.includes("\0")) {
        throw new ApiError(400, "That isn't a valid product id.");
      }
      return cached(request, `product:${id}`, async () => {
        const product = await store.get(id);
        if (!product) {
          throw new ApiError(404, "No such product.");
        }
        return { product: presentProduct(product, imageBaseUrl) };
      });
    }
    if (path === "/v1/categories") {
      allow("GET");
      return cached(request, "categories", categories);
    }
    if (path === "/v1/sources") {
      allow("GET");
      return json(await sources());
    }
    if (path === "/v1/refresh") {
      allow("POST");
      return refresh(request);
    }
    throw new ApiError(404, "Not found.");
  }

  return async (request) => {
    try {
      return await route(request);
    } catch (error) {
      if (error instanceof ApiError) {
        return json(
          { error: error.message },
          error.status,
          error.status === 401 ? { "www-authenticate": "Bearer" } : {},
        );
      }
      log.error(`${request.method} ${new URL(request.url).pathname}: ${message(error)}`);
      return json({ error: "Something went wrong. The service's log has the details." }, 500);
    }
  };
}
