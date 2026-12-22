// Helpers shared by the catalog's tests. Nothing here is used by the service itself.
import type { Source } from "./config.ts";
import { sourceSchema } from "./config.ts";
import type { HttpClient, HttpResponse } from "./http.ts";
import { HttpError } from "./http.ts";
import type { Logger } from "./log.ts";
import type { ProductRecord } from "./types.ts";

type Reply = string | { status: number; body?: string } | Error | (() => string | Error);

/** A web with only the pages we put in it. Anything else is a 404. */
export function fakeHttp(routes: Record<string, Reply>): HttpClient & { requests: string[] } {
  const requests: string[] = [];
  return {
    requests,
    async get(url): Promise<HttpResponse> {
      requests.push(url);
      let reply = routes[url];
      if (typeof reply === "function") reply = reply();
      if (reply instanceof Error) throw reply;
      if (reply === undefined) return { status: 404, ok: false, text: "not found", url };
      if (typeof reply === "string") return { status: 200, ok: true, text: reply, url };
      return { status: reply.status, ok: reply.status < 300, text: reply.body ?? "", url };
    },
  };
}

export const httpFailure = (status: number) => new HttpError(`The store answered ${status}`, status);

export function source(overrides: Record<string, unknown> = {}): Source {
  return sourceSchema.parse({ id: "shop", name: "Shop", type: "shopify", baseUrl: "https://shop.test", ...overrides });
}

export function recordingLog(): Logger & { lines: string[] } {
  const lines: string[] = [];
  return {
    lines,
    info: (m) => void lines.push(`info ${m}`),
    warn: (m) => void lines.push(`warn ${m}`),
    error: (m) => void lines.push(`error ${m}`),
  };
}

let counter = 0;

/** A product the way Shopify's /products.json lists it. */
export function shopifyProduct(overrides: Record<string, unknown> = {}) {
  const id = overrides.id ?? ++counter + 1000;
  return {
    id,
    title: "Thatcher Sofa",
    handle: `thatcher-sofa-${id}`,
    body_html: "<p>A deep, comfy sofa.</p>",
    vendor: "Shop",
    product_type: "Sofa",
    variants: [{ title: "Default Title", sku: `sku-${id}`, price: "1000.00", compare_at_price: null, available: true }],
    images: [{ src: `https://cdn.test/${id}.jpg`, position: 1 }],
    ...overrides,
  };
}

/** A product page with schema.org markup, like the ones furniture stores publish. */
export function productPage(options: { name?: string; price?: string; text?: string; extra?: Record<string, unknown>; breadcrumbs?: string[] } = {}): string {
  const { name = "Thatcher Sofa", price = "1000.00", text = "", extra = {}, breadcrumbs = ["Home", "Sofas"] } = options;
  const product = {
    "@context": "https://schema.org",
    "@type": "Product",
    name,
    brand: { "@type": "Brand", name: "Shop" },
    description: "A deep, comfy sofa.",
    image: ["https://cdn.test/a.jpg"],
    offers: [{ "@type": "Offer", price, priceCurrency: "USD", availability: "https://schema.org/InStock", sku: "sku-1" }],
    ...extra,
  };
  const trail = {
    "@context": "https://schema.org",
    "@type": "BreadcrumbList",
    itemListElement: [...breadcrumbs, name].map((n, i) => ({ "@type": "ListItem", position: i + 1, name: n })),
  };
  return `<html><body><nav>Menu</nav>
    <script type="application/ld+json">${JSON.stringify(product)}</script>
    <script type="application/ld+json">${JSON.stringify(trail)}</script>
    <main><h1>${name}</h1><p>${text}</p></main></body></html>`;
}

/** A ready-to-store product, for tests that start from the database rather than from a store. */
export function record(overrides: Partial<ProductRecord> = {}): ProductRecord {
  const id = overrides.id ?? `shop:${++counter}`;
  return {
    id,
    source: "shop",
    externalId: id.split(":")[1] ?? id,
    url: `https://shop.test/products/${id.replace(":", "-")}`,
    title: "Thatcher Sofa",
    brand: "Shop",
    description: null,
    category: "sofa",
    priceCents: 100000,
    priceMaxCents: 100000,
    compareAtCents: null,
    currency: "USD",
    inStock: true,
    dimensions: { widthCm: null, depthCm: null, heightCm: null },
    dimensionsSource: null,
    images: [],
    variants: [],
    contentHash: `hash-${id}`,
    ...overrides,
  };
}
