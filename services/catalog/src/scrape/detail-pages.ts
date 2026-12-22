import { openPage } from "../adapters/open-page.ts";
import type { OpenedPage } from "../adapters/open-page.ts";
import { isForbiddenByRobots, isRefusal, Patience } from "../adapters/patience.ts";
import type { HttpClient, HttpResponse } from "../http-types.ts";
import type { Lease, ProductForSizing } from "../ingest/types.ts";
import { message } from "../message.ts";
import { isComplete } from "../size.ts";
import type { Source } from "../sources.ts";
import { sizesFromPage } from "./sizes-from-page.ts";
import type { ScrapeDeps } from "./types.ts";

type Visit = { product: ProductForSizing; opened: OpenedPage };

const PAGE_RETRY_DAYS = 14;
const MAX_FAILURES_IN_A_ROW = 10;

export async function readDetailPages(source: Source, lease: Lease, deps: ScrapeDeps): Promise<number> {
  const { store, log } = deps;
  const products = await store.productsNeedingDetail(source.id, PAGE_RETRY_DAYS, source.maxDetailPages);
  const patience = new Patience(MAX_FAILURES_IN_A_ROW);
  let sized = 0;
  for await (const { product, opened } of visitInTurn(products, deps)) {
    if ("problem" in opened) {
      await handleProblem(opened.problem, product);
    } else {
      patience.noteAnswer(opened.response);
      sized += (await readAnswer(product, opened.response)) ? 1 : 0;
    }
    if (patience.isOver) {
      log.warn(`${source.id}: ${source.name} isn't giving us its product pages. Leaving them for the next run.`);
      break;
    }
  }
  return sized;

  async function handleProblem(problem: unknown, product: ProductForSizing): Promise<void> {
    if (deps.signal?.aborted === true) {
      throw problem;
    }
    if (isForbiddenByRobots(problem)) {
      await store.saveDetail(lease, product.id, null);
    } else {
      patience.noteFailure(problem);
      log.warn(`${source.id}: couldn't read ${product.url}: ${message(problem)}`);
    }
  }

  async function readAnswer(product: ProductForSizing, { ok, status, text }: HttpResponse): Promise<boolean> {
    if (isRefusal(status)) {
      return false;
    }
    const detail = ok ? sizesFromPage(product, text, source, deps.rugHeightCm) : null;
    await store.saveDetail(lease, product.id, detail);
    return detail?.sizes.some(({ dimensions }) => isComplete(dimensions)) ?? false;
  }
}

async function* visitInTurn(
  products: readonly ProductForSizing[],
  { http, signal }: ScrapeDeps,
): AsyncGenerator<Visit> {
  for (const product of products) {
    if (signal?.aborted === true) {
      return;
    }
    yield visit(http, product);
  }
}

async function visit(http: HttpClient, product: ProductForSizing): Promise<Visit> {
  return { product, opened: await openPage(http, product.url) };
}
