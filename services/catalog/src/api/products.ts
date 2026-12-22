import type { Product, ProductList } from "../contract.ts";
import type { CatalogReader, ProductQuery } from "../read/types.ts";
import { ApiError } from "./api-error.ts";
import { presentFound, presentProduct } from "./present.ts";

export type Shelf = { store: CatalogReader; imageBaseUrl: string };

export async function listProducts(query: ProductQuery, { store, imageBaseUrl }: Shelf): Promise<ProductList> {
  const { items, total } = await store.query(query);
  return {
    items: items.map((item) => presentFound(item, imageBaseUrl)),
    total,
    limit: query.limit,
    offset: query.offset,
  };
}

export async function findProduct(id: string, { store, imageBaseUrl }: Shelf): Promise<{ product: Product }> {
  const product = await store.get(id);
  if (!product) {
    throw new ApiError(404, "No such product.");
  }
  return { product: presentProduct(product, imageBaseUrl) };
}

export function readProductId(encoded: string): string {
  const id = decode(encoded);
  if (id === null || id.includes("\0")) {
    throw new ApiError(400, "That isn't a valid product id.");
  }
  return id;
}

function decode(encoded: string): string | null {
  try {
    return decodeURIComponent(encoded);
  } catch {
    return null;
  }
}
