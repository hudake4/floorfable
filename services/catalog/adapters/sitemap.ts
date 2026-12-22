import { HttpError, RobotsError } from "../http.ts";
import { parseDimensions } from "../dimensions.ts";
import { htmlToText, readSitemap } from "../html.ts";
import type { RawProduct } from "../types.ts";
import { readProductPage } from "./page.ts";
import { sameSite, type Adapter, type AdapterContext } from "./types.ts";

/**
 * For stores that aren't on Shopify: reads the sitemap, opens each product page and takes what its
 * schema.org markup says. Slower than a product list, since it is one request per product.
 */

const MAX_SITEMAP_FILES = 50;
/** If this many pages in a row fail, the store is probably blocking or down, and going on only annoys it. */
const MAX_FAILURES_IN_A_ROW = 15;

async function collectProductUrls({ source, http, log }: AdapterContext): Promise<string[]> {
  const origin = new URL(source.baseUrl).origin;
  const isProduct = new RegExp(source.productUrlPattern ?? "/products?/");
  const queue = [...(source.sitemaps ?? [`${origin}/sitemap.xml`])];
  const visited = new Set<string>();
  const products = new Set<string>();

  while (queue.length > 0 && visited.size < MAX_SITEMAP_FILES && products.size < source.maxPages) {
    const url = queue.shift()!;
    if (visited.has(url) || !sameSite(url, source.baseUrl)) continue;
    visited.add(url);
    const response = await http.get(url, { accept: "application/xml,text/xml" });
    if (!response.ok) {
      // Only the first sitemap has to exist. A dead link to a later one is the store's mess.
      if (visited.size === 1) throw new HttpError(`${source.name}'s sitemap at ${url} answered ${response.status}`, response.status);
      log.warn(`${source.id}: sitemap ${url} answered ${response.status}`);
      continue;
    }
    const { urls, isIndex } = readSitemap(response.text);
    for (const found of urls) {
      if (isIndex) queue.push(found);
      else if (sameSite(found, source.baseUrl) && isProduct.test(found)) products.add(found);
    }
  }
  return [...products].slice(0, source.maxPages);
}

export const sitemap: Adapter = async function* (context) {
  const { source, http, log } = context;
  const urls = await collectProductUrls(context);
  log.info(`${source.id}: found ${urls.length} product pages in the sitemap`);
  let failures = 0;

  for (const url of urls) {
    let html: string;
    try {
      const response = await http.get(url, { accept: "text/html" });
      if (!response.ok) continue;
      html = response.text;
      failures = 0;
    } catch (error) {
      // robots.txt asking us to stay out of one page is not an error. Anything else counts against the store.
      if (error instanceof RobotsError && /asks bots not to fetch/.test(error.message)) continue;
      if (++failures >= MAX_FAILURES_IN_A_ROW) throw error;
      log.warn(`${source.id}: couldn't read ${url}: ${error instanceof Error ? error.message : error}`);
      continue;
    }

    const page = readProductPage(html, source.defaultUnit);
    if (!page.isProduct || !page.title) continue;
    const pathname = new URL(url).pathname.replace(/^\/+|\/+$/g, "");
    const raw: RawProduct = {
      externalId: pathname,
      url,
      title: page.title,
      brand: page.brand,
      description: page.description,
      breadcrumbs: page.breadcrumbs,
      images: page.images,
      variants: page.variants,
      dimensions: page.dimensions,
      dimensionsFrom: "structured",
    };
    // Markup rarely has sizes but the page's words often do. Read them here, where the page is already in hand.
    if (!raw.dimensions) {
      const sized = parseDimensions(htmlToText(html), source.defaultUnit);
      if (sized) Object.assign(raw, { dimensions: sized, dimensionsFrom: "page" });
    }
    yield raw;
  }
};
