import { readSitemap } from "../html.ts";
import { HttpError, RobotsError } from "../http.ts";
import { sameSite } from "../net.ts";
import { message } from "../types.ts";
import { readProductPage } from "./page.ts";
import { isBlocked, MAX_BLOCKED_IN_A_ROW } from "./types.ts";
import type { Adapter, AdapterContext } from "./types.ts";

/**
 * For stores that aren't on Shopify: reads the sitemap, opens each product page and takes what its
 * schema.org markup says. Slower than a product list, since it is one request per product.
 */

const MAX_SITEMAP_FILES = 50;
/** If this many pages in a row fail, the store is probably down, and going on only annoys it. */
const MAX_FAILURES_IN_A_ROW = 15;

async function collectProductUrls({
  source,
  http,
  log,
}: AdapterContext): Promise<{ urls: string[]; missing: string | null }> {
  const isProduct = new RegExp(source.productUrlPattern ?? "/products?/");
  const queue = [...(source.sitemaps ?? [`${new URL(source.baseUrl).origin}/sitemap.xml`])];
  const visited = new Set<string>();
  const products = new Set<string>();
  let missing: string | null = null;

  while (queue.length > 0) {
    const url = queue.shift()!;
    if (visited.has(url) || !sameSite(url, source.baseUrl)) {
      continue;
    }
    if (visited.size >= MAX_SITEMAP_FILES) {
      missing = `it has more than ${MAX_SITEMAP_FILES} sitemap files`;
      break;
    }
    visited.add(url);
    const first = visited.size === 1;
    let problem: string | null = null;
    try {
      const response = await http.get(url, { accept: "application/xml,text/xml" });
      const { urls, isIndex, isSitemap } = readSitemap(response.text);
      if (!response.ok) {
        problem = `sitemap ${url} answered ${response.status}`;
      }
      // A "checking your browser" page comes with a 200 and no addresses. That isn't an empty shop.
      else if (!isSitemap) {
        problem = `sitemap ${url} isn't a sitemap`;
      } else if (isIndex) {
        queue.push(...urls);
      } else {
        for (const found of urls) if (sameSite(found, source.baseUrl) && isProduct.test(found)) products.add(found);
      }
    } catch (error) {
      if (first) {
        throw error;
      }
      problem = `sitemap ${url} couldn't be read: ${message(error)}`;
    }
    if (problem) {
      // The first sitemap has to work. Without a later one we can still read products, just not tell which are gone.
      if (first) {
        throw new HttpError(`${source.name}'s ${problem}`);
      }
      log.warn(`${source.id}: ${problem}`);
      missing = problem;
    }
  }
  if (products.size > source.maxPages) {
    missing = `it lists ${products.size} products and only ${source.maxPages} are read per run`;
  }
  return { urls: [...products], missing };
}

/** The address without what changes from link to link. The query stays, since some stores put the product's id in it. */
export function externalIdOf(url: string): string {
  const { pathname, searchParams } = new URL(url);
  const kept = [...searchParams]
    .filter(([name]) => !/^(utm_.*|gclid|fbclid|ref)$/i.test(name))
    .sort(([a], [b]) => a.localeCompare(b));
  return pathname.replaceAll(/^\/+|\/+$/g, "") + (kept.length > 0 ? `?${new URLSearchParams(kept)}` : "");
}

export const sitemap: Adapter = async function* sitemap(context) {
  const { source, http, log } = context;
  const { urls, missing } = await collectProductUrls(context);
  log.info(`${source.id}: found ${urls.length} product pages in the sitemap`);
  // Listed is listed, even if its page isn't opened this time.
  const stillListed = urls.slice(source.maxPages).map(externalIdOf);
  let failures = 0;
  let blocked = 0;

  for (const url of urls.slice(0, source.maxPages)) {
    const externalId = externalIdOf(url);
    let response;
    try {
      response = await http.get(url, { accept: "text/html" });
    } catch (error) {
      stillListed.push(externalId);
      // robots.txt asking us to stay out of one page is not an error. Anything else counts against the store.
      if (error instanceof RobotsError && error.forbidden) {
        continue;
      }
      if (
        error instanceof HttpError &&
        error.status !== undefined &&
        isBlocked(error.status) &&
        ++blocked >= MAX_BLOCKED_IN_A_ROW
      ) {
        throw error;
      }
      if (++failures >= MAX_FAILURES_IN_A_ROW) {
        throw error;
      }
      log.warn(`${source.id}: couldn't read ${url}: ${message(error)}`);
      continue;
    }
    failures = 0;
    if (isBlocked(response.status)) {
      stillListed.push(externalId);
      if (++blocked >= MAX_BLOCKED_IN_A_ROW) {
        throw new HttpError(
          `${source.name} is refusing us: ${blocked} pages in a row answered ${response.status}`,
          response.status,
        );
      }
      continue;
    }
    blocked = 0;
    // 404 and 410 mean it's gone. Anything else says nothing about the product.
    if (response.status === 404 || response.status === 410) {
      continue;
    }
    const page = response.ok ? readProductPage(response.text, source.defaultUnit) : null;
    if (!page?.isProduct || !page.title) {
      stillListed.push(externalId);
      continue;
    }
    yield {
      externalId,
      url,
      title: page.title,
      brand: page.brand,
      description: page.description,
      sizeText: page.sizeText,
      breadcrumbs: page.breadcrumbs,
      images: page.images,
      variants: page.variants,
      dimensions: page.dimensions,
      fromPage: true,
    };
  }
  return { complete: missing === null, reason: missing ?? undefined, stillListed };
};
