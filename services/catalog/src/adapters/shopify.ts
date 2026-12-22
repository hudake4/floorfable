import { z } from "zod";

import { HttpError } from "../http-error.ts";
import type { RawProduct } from "../types.ts";
import type { AdapterContext, ScanReport } from "./types.ts";

const PAGE_SIZE = 250;
const MAX_PAGES = 200;

const money = z.union([z.string(), z.number()]).nullish();
const id = z.union([z.number(), z.string()]);

const variantSchema = z.object({
  id: id.nullish(),
  title: z.string().nullish(),
  sku: z.string().nullish(),
  price: money,
  compare_at_price: money,
  available: z.boolean().nullish(),
});

const productSchema = z.object({
  id,
  title: z.string(),
  handle: z.string(),
  body_html: z.string().nullish(),
  vendor: z.string().nullish(),
  product_type: z.string().nullish(),
  variants: z.array(variantSchema).default([]),
  images: z.array(z.object({ src: z.string(), position: z.number().nullish() })).default([]),
});

const pageSchema = z.object({ products: z.array(z.unknown()) });
const namedSchema = z.object({ id });

type ShopifyProduct = z.infer<typeof productSchema>;
type Unreadable = { stillListed: string[]; nameless: number };

export async function* shopify(context: AdapterContext): AsyncGenerator<RawProduct, ScanReport> {
  const { origin } = new URL(context.source.baseUrl);
  const unreadable: Unreadable = { stillListed: [], nameless: 0 };
  for await (const entries of readPages(context, origin)) {
    for (const entry of entries) {
      const { data } = productSchema.safeParse(entry);
      if (data) {
        yield toRaw(data, origin);
      } else {
        noteUnreadable(entry, unreadable);
      }
    }
    if (entries.length < PAGE_SIZE) {
      return reportOn(unreadable, context);
    }
  }
  return {
    complete: false,
    reason: `it has more than ${MAX_PAGES * PAGE_SIZE} products`,
    stillListed: unreadable.stillListed,
  };
}

async function* readPages(context: AdapterContext, origin: string): AsyncGenerator<unknown[]> {
  for (let page = 1; page <= MAX_PAGES; page++) {
    yield readPage(context, `${origin}/products.json?limit=${PAGE_SIZE}&page=${page}`);
  }
}

async function readPage({ http, source }: AdapterContext, url: string): Promise<unknown[]> {
  const { ok, status, text } = await http.get(url, { accept: "application/json" });
  if (!ok) {
    throw new HttpError(`${source.name} answered ${status} for its product list. Is it a Shopify store?`, status);
  }
  try {
    return pageSchema.parse(JSON.parse(text)).products;
  } catch {
    throw new HttpError(
      `${source.name}'s product list isn't in the shape Shopify uses. Is it a Shopify store?`,
      status,
    );
  }
}

function noteUnreadable(entry: unknown, unreadable: Unreadable): void {
  const { data } = namedSchema.safeParse(entry);
  if (data) {
    unreadable.stillListed.push(String(data.id));
  } else {
    unreadable.nameless += 1;
  }
}

function reportOn({ stillListed, nameless }: Unreadable, { source, log }: AdapterContext): ScanReport {
  const skipped = nameless + stillListed.length;
  if (skipped > 0) {
    log.warn(`${source.id}: skipped ${skipped} products that were missing basic fields`);
  }
  return nameless > 0
    ? { complete: false, reason: `${nameless} products had no id`, stillListed }
    : { complete: true, stillListed };
}

function toRaw(product: ShopifyProduct, origin: string): RawProduct {
  const images = product.images.toSorted((one, other) => (one.position ?? 0) - (other.position ?? 0));
  return {
    externalId: String(product.id),
    url: `${origin}/products/${product.handle}`,
    title: product.title,
    brand: product.vendor,
    description: product.body_html,
    productType: product.product_type,
    images: images.map(({ src }) => src),
    variants: product.variants.map((variant) => ({
      externalId: toText(variant.id),
      title: variant.title ?? null,
      sku: variant.sku,
      price: variant.price,
      compareAtPrice: variant.compare_at_price,
      available: variant.available,
    })),
  };
}

function toText(value: number | string | null | undefined): string | null {
  return value === null || value === undefined ? null : String(value);
}
