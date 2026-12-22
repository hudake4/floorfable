import { z } from "zod";

import { HttpError } from "../http.ts";
import type { RawProduct } from "../types.ts";
import type { Adapter } from "./types.ts";

/**
 * Reads a Shopify store through `/products.json`, the public list every Shopify shop publishes.
 * It has titles, prices, stock, pictures and the store's own product type, but rarely sizes.
 */

const PAGE_SIZE = 250;
/** 250 products a page: this is more than any store we'd read has, and stops a store that never ends. */
const MAX_PAGES = 200;

const money = z.union([z.string(), z.number()]).nullish();
const id = z.union([z.number(), z.string()]);

const productSchema = z.object({
  id,
  title: z.string(),
  handle: z.string(),
  body_html: z.string().nullish(),
  vendor: z.string().nullish(),
  product_type: z.string().nullish(),
  variants: z
    .array(
      z.object({
        id: id.nullish(),
        title: z.string().nullish(),
        sku: z.string().nullish(),
        price: money,
        compare_at_price: money,
        available: z.boolean().nullish(),
      }),
    )
    .default([]),
  images: z.array(z.object({ src: z.string(), position: z.number().nullish() })).default([]),
});

type ShopifyProduct = z.infer<typeof productSchema>;

export function toRaw(product: ShopifyProduct, origin: string): RawProduct {
  return {
    externalId: String(product.id),
    url: `${origin}/products/${product.handle}`,
    title: product.title,
    brand: product.vendor,
    description: product.body_html,
    productType: product.product_type,
    images: [...product.images].sort((a, b) => (a.position ?? 0) - (b.position ?? 0)).map((image) => image.src),
    variants: product.variants.map((v) => ({
      externalId: v.id == null ? null : String(v.id),
      title: v.title ?? null,
      sku: v.sku,
      price: v.price,
      compareAtPrice: v.compare_at_price,
      available: v.available,
    })),
  };
}

export const shopify: Adapter = async function* shopify({ source, http, log }) {
  const { origin } = new URL(source.baseUrl);
  const stillListed: string[] = [];
  let nameless = 0;

  for (let page = 1; page <= MAX_PAGES; page++) {
    const response = await http.get(`${origin}/products.json?limit=${PAGE_SIZE}&page=${page}`, {
      accept: "application/json",
    });
    if (!response.ok) {
      throw new HttpError(
        `${source.name} answered ${response.status} for its product list. Is it a Shopify store?`,
        response.status,
      );
    }

    let list: unknown[];
    try {
      list = z.object({ products: z.array(z.unknown()) }).parse(JSON.parse(response.text)).products;
    } catch {
      throw new HttpError(
        `${source.name}'s product list isn't in the shape Shopify uses. Is it a Shopify store?`,
        response.status,
      );
    }

    for (const entry of list) {
      const parsed = productSchema.safeParse(entry);
      if (parsed.success) {
        yield toRaw(parsed.data, origin);
        continue;
      }
      const known = z.object({ id }).safeParse(entry);
      if (known.success) {
        stillListed.push(String(known.data.id));
      } else {
        nameless++;
      }
    }
    if (list.length < PAGE_SIZE) {
      const skipped = nameless + stillListed.length;
      if (skipped > 0) {
        log.warn(`${source.id}: skipped ${skipped} products that were missing basic fields`);
      }
      return {
        complete: nameless === 0,
        reason: nameless > 0 ? `${nameless} products had no id` : undefined,
        stillListed,
      };
    }
  }
  return { complete: false, reason: `it has more than ${MAX_PAGES * PAGE_SIZE} products`, stillListed };
};
