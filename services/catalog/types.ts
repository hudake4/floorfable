/** Everything the catalog service passes around. Money is kept in cents inside the service and shown in major units by the API. */

export type Group = "seating" | "tables" | "beds" | "storage" | "decor";

export interface Category {
  slug: string;
  label: string;
  group: Group;
}

/** Sizes in centimetres. Width is the long side seen from the front, depth runs front to back, height is overall. */
export interface Dimensions {
  widthCm: number | null;
  depthCm: number | null;
  heightCm: number | null;
}

/** Where the sizes came from: a structured field, the store's listing text, or the product's own page. */
export type DimensionSource = "structured" | "description" | "page";

export interface RawVariant {
  title: string | null;
  sku?: string | null;
  /** In major units (dollars), as the store prints it. */
  price?: number | string | null;
  compareAtPrice?: number | string | null;
  available?: boolean | null;
}

/** What an adapter found for one product, before it is cleaned up. */
export interface RawProduct {
  externalId: string;
  url: string;
  title: string;
  brand?: string | null;
  /** Plain text or HTML. */
  description?: string | null;
  productType?: string | null;
  /** The store's own category trail, outermost first. */
  breadcrumbs?: string[];
  images: string[];
  variants: RawVariant[];
  /** Sizes the adapter already found. */
  dimensions?: Partial<Dimensions> | null;
  /** Where those sizes came from. Defaults to "structured". */
  dimensionsFrom?: DimensionSource;
}

export interface Variant {
  title: string | null;
  sku: string | null;
  priceCents: number | null;
  inStock: boolean;
}

/** A product ready to store. */
export interface ProductRecord {
  id: string;
  source: string;
  externalId: string;
  url: string;
  title: string;
  brand: string | null;
  description: string | null;
  category: string;
  priceCents: number | null;
  priceMaxCents: number | null;
  compareAtCents: number | null;
  currency: string;
  inStock: boolean;
  dimensions: Dimensions;
  dimensionsSource: DimensionSource | null;
  images: string[];
  variants: Variant[];
  contentHash: string;
}

export const noDimensions = (): Dimensions => ({ widthCm: null, depthCm: null, heightCm: null });
export const hasAnyDimension = (d: Dimensions) => d.widthCm !== null || d.depthCm !== null || d.heightCm !== null;
