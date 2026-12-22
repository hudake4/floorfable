import { HttpError } from "../http-error.ts";
import { message } from "../message.ts";
import type { RawProduct } from "../types.ts";
import { openPages } from "./open-page.ts";
import type { OpenedPage } from "./open-page.ts";
import { readProductPage } from "./page.ts";
import { isForbiddenByRobots, isRefusal, Patience } from "./patience.ts";
import { collectProductUrls } from "./sitemap-files.ts";
import type { AdapterContext, ScanReport } from "./types.ts";

type Outcome = RawProduct | "gone" | "unread";

const MAX_FAILURES_IN_A_ROW = 15;

export async function* sitemap(context: AdapterContext): AsyncGenerator<RawProduct, ScanReport> {
  const { source, http, log } = context;
  const { urls, missing } = await collectProductUrls(context);
  log.info(`${source.id}: found ${urls.length} product pages in the sitemap`);
  const stillListed = urls.slice(source.maxPages).map((url) => externalIdOf(url));
  const patience = new Patience(MAX_FAILURES_IN_A_ROW);

  for await (const opened of openPages(http, urls.slice(0, source.maxPages))) {
    keepGoingOrThrow(opened, patience, context);
    const outcome = readOutcome(opened, context);
    if (outcome === "unread") {
      stillListed.push(externalIdOf(opened.url));
    } else if (outcome !== "gone") {
      yield outcome;
    }
  }
  return missing === null ? { complete: true, stillListed } : { complete: false, reason: missing, stillListed };
}

export function externalIdOf(url: string): string {
  const { pathname, searchParams } = new URL(url);
  const kept = [...searchParams]
    .filter(([name]) => !/^(?:utm_.*|gclid|fbclid|ref)$/iu.test(name))
    .toSorted(([one], [other]) => one.localeCompare(other));
  const query = kept.length > 0 ? `?${new URLSearchParams(kept).toString()}` : "";
  return pathname.replaceAll(/^\/+|\/+$/gu, "") + query;
}

function keepGoingOrThrow(opened: OpenedPage, patience: Patience, { source, log }: AdapterContext): void {
  if ("response" in opened) {
    patience.noteAnswer(opened.response);
    if (patience.isOver) {
      const { status } = opened.response;
      const refusals = patience.refusalsInARow;
      throw new HttpError(`${source.name} is refusing us: ${refusals} pages in a row answered ${status}`, status);
    }
  } else if (!isForbiddenByRobots(opened.problem)) {
    patience.noteFailure(opened.problem);
    if (patience.isOver) {
      throw opened.problem;
    }
    log.warn(`${source.id}: couldn't read ${opened.url}: ${message(opened.problem)}`);
  }
}

function readOutcome(opened: OpenedPage, { source }: AdapterContext): Outcome {
  if (!("response" in opened) || isRefusal(opened.response.status)) {
    return "unread";
  }
  const { status, ok, text } = opened.response;
  if (status === 404 || status === 410) {
    return "gone";
  }
  const page = ok ? readProductPage(text, source.defaultUnit) : null;
  if (page?.isProduct !== true || page.title === null) {
    return "unread";
  }
  const { title, brand, description, sizeText, breadcrumbs, images, variants, dimensions } = page;
  return {
    externalId: externalIdOf(opened.url),
    url: opened.url,
    title,
    brand,
    description,
    sizeText,
    breadcrumbs,
    images,
    variants,
    dimensions,
    fromPage: true,
  };
}
