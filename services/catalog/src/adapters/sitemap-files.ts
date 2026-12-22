import { HttpError } from "../http-error.ts";
import { message } from "../message.ts";
import { sameSite } from "../net.ts";
import { readSitemap } from "../sitemap-xml.ts";
import type { AdapterContext } from "./types.ts";

export type ProductUrls = { urls: string[]; missing: string | null };

type Reading = { urls: string[]; isIndex: boolean; problem: string | null };

const MAX_FILES = 50;

export async function collectProductUrls(context: AdapterContext): Promise<ProductUrls> {
  const { source, log } = context;
  const isProduct = new RegExp(source.productUrlPattern ?? "/products?/", "u");
  const queue = [...(source.sitemaps ?? [`${new URL(source.baseUrl).origin}/sitemap.xml`])];
  const products = new Set<string>();
  let missing: string | null = null;

  for await (const { urls, isIndex, problem } of readFiles(context, queue)) {
    if (problem !== null) {
      log.warn(`${source.id}: ${problem}`);
      missing = problem;
    }
    if (isIndex) {
      queue.push(...urls);
    } else {
      addAll(
        products,
        urls.filter((url) => sameSite(url, source.baseUrl) && isProduct.test(url)),
      );
    }
  }
  if (products.size > source.maxPages) {
    missing = `it lists ${products.size} products and only ${source.maxPages} are read per run`;
  }
  return { urls: [...products], missing };
}

async function* readFiles(context: AdapterContext, queue: readonly string[]): AsyncGenerator<Reading> {
  const visited = new Set<string>();
  for (const url of queue) {
    if (!visited.has(url) && sameSite(url, context.source.baseUrl)) {
      if (visited.size >= MAX_FILES) {
        yield unread(`it has more than ${MAX_FILES} sitemap files`);
        return;
      }
      yield visited.size === 0 ? readFirstFile(context, url) : readLaterFile(context, url);
      visited.add(url);
    }
  }
}

async function readFirstFile(context: AdapterContext, url: string): Promise<Reading> {
  const reading = await readFile(context, url);
  if (reading.problem !== null) {
    throw new HttpError(`${context.source.name}'s ${reading.problem}`);
  }
  return reading;
}

async function readLaterFile(context: AdapterContext, url: string): Promise<Reading> {
  try {
    return await readFile(context, url);
  } catch (error) {
    return unread(`sitemap ${url} couldn't be read: ${message(error)}`);
  }
}

async function readFile({ http }: AdapterContext, url: string): Promise<Reading> {
  const { ok, status, text } = await http.get(url, { accept: "application/xml,text/xml" });
  if (!ok) {
    return unread(`sitemap ${url} answered ${status}`);
  }
  const { urls, isIndex, isSitemap } = readSitemap(text);
  return isSitemap ? { urls, isIndex, problem: null } : unread(`sitemap ${url} isn't a sitemap`);
}

function unread(problem: string): Reading {
  return { urls: [], isIndex: false, problem };
}

function addAll<Item>(target: Set<Item>, items: readonly Item[]): void {
  for (const item of items) {
    target.add(item);
  }
}
