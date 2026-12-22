import type { z } from "zod";
import {
  categoriesSchema,
  errorSchema,
  productListSchema,
  productResponseSchema,
  type Categories,
  type Product,
  type ProductList,
} from "../../../services/catalog/src/contract.ts";

export type { ListedProduct, Product, ProductList, ProductVariant } from "../../../services/catalog/src/contract.ts";

/**
 * Asks the furniture catalog service for products. For server code only: it holds the service's token.
 * Set CATALOG_API_URL and, unless the service runs on this computer, CATALOG_API_TOKEN.
 */

export class CatalogError extends Error {
  /** The service's answer, or null when it couldn't be reached or didn't make sense. */
  readonly status: number | null;

  constructor(message: string, status: number | null) {
    super(message);
    this.name = "CatalogError";
    this.status = status;
  }
}

/** Sizes in centimetres and prices in dollars. Every size, price and stock condition is met by one and the same option. */
export interface FurnitureSearch {
  category?: string[];
  group?: string[];
  /** Kinds of room, as in a floor plan. */
  room?: string[];
  source?: string[];
  q?: string;
  minPrice?: number;
  maxPrice?: number;
  maxWidth?: number;
  maxDepth?: number;
  maxHeight?: number;
  inStock?: boolean;
  currency?: string;
  sort?: "relevance" | "newest" | "price_asc" | "price_desc" | "name";
  limit?: number;
  offset?: number;
}

const TIMEOUT_MS = 5000;

async function ask<T>(path: string, schema: z.ZodType<T>): Promise<T> {
  const base = process.env.CATALOG_API_URL || "http://127.0.0.1:4100";
  const token = process.env.CATALOG_API_TOKEN;
  let response: Response;
  let body: unknown;
  try {
    response = await fetch(new URL(path, base), {
      headers: token ? { authorization: `Bearer ${token}` } : {},
      signal: AbortSignal.timeout(TIMEOUT_MS),
    });
    body = await response.json();
  } catch (error) {
    throw new CatalogError(`The furniture catalog couldn't be reached: ${error instanceof Error ? error.message : error}`, null);
  }
  if (!response.ok) {
    const problem = errorSchema.safeParse(body);
    throw new CatalogError(problem.success ? problem.data.error : `The furniture catalog answered ${response.status}`, response.status);
  }
  const parsed = schema.safeParse(body);
  if (!parsed.success) throw new CatalogError("The furniture catalog answered in a form this version of the app doesn't know.", null);
  return parsed.data;
}

export function searchFurniture(search: FurnitureSearch = {}): Promise<ProductList> {
  const query = new URLSearchParams();
  for (const [name, value] of Object.entries(search)) {
    if (value !== undefined) query.set(name, String(value));
  }
  return ask(`/v1/products?${query}`, productListSchema);
}

/** One product, even after its store stopped selling it. Null if there never was one. */
export async function getFurniture(id: string): Promise<Product | null> {
  try {
    return (await ask(`/v1/products/${encodeURIComponent(id)}`, productResponseSchema)).product;
  } catch (error) {
    if (error instanceof CatalogError && error.status === 404) return null;
    throw error;
  }
}

export const listFurnitureCategories = (): Promise<Categories> => ask("/v1/categories", categoriesSchema);
