/** Everything the catalog service passes around. Money is in cents and sizes in centimetres until the API's edge. */

export type Group = "seating" | "tables" | "beds" | "storage" | "kitchen-bath" | "outdoor" | "decor";

/** The same list as ROOM_KINDS in the app's `src/lib/plan/schema.ts`. A test in the app keeps the two in step. */
export const ROOMS = [
  "living",
  "dining",
  "kitchen",
  "bedroom",
  "bathroom",
  "hallway",
  "closet",
  "laundry",
  "office",
  "garage",
  "outdoor",
  "other",
] as const;
export type Room = (typeof ROOMS)[number];

export type Category = {
  slug: string;
  label: string;
  group: Group;
  /** Rooms it usually belongs in, most typical first. */
  rooms: readonly Room[];
  /** Other words shoppers use for it. */
  synonyms: readonly string[];
};

/**
 * Width runs left to right seen from the front, depth runs front to back, height is overall.
 * For things you lie on (beds, mattresses, chaises) that makes the width the narrow side and the
 * head-to-foot length the depth.
 */
export type Dimensions = {
  widthCm: number | null;
  depthCm: number | null;
  heightCm: number | null;
};

export type DimensionSource = "structured" | "option" | "description" | "page";

export type RawVariant = {
  externalId?: string | null;
  title: string | null;
  sku?: string | null;
  /** In major units (dollars), as the store prints it. */
  price?: number | string | null;
  compareAtPrice?: number | string | null;
  /** The currency the page states, if it does. */
  currency?: string | null;
  available?: boolean | null;
  dimensions?: Dimensions | null;
};

/** What an adapter found for one product, before it is cleaned up. */
export type RawProduct = {
  externalId: string;
  url: string;
  title: string;
  brand?: string | null;
  /** Plain text or HTML. */
  description?: string | null;
  /** Text from the page's own size section, when the adapter read the page. */
  sizeText?: string | null;
  productType?: string | null;
  /** The store's own category trail, outermost first. */
  breadcrumbs?: string[];
  images: string[];
  variants: RawVariant[];
  /** A size stated in the markup for the product as a whole. */
  dimensions?: Dimensions | null;
  /** The adapter read the product's own page, so what it didn't find there isn't there. */
  fromPage?: boolean;
};

export type VariantRecord = {
  id: string;
  externalId: string;
  title: string | null;
  sku: string | null;
  priceCents: number | null;
  compareAtCents: number | null;
  currency: string;
  inStock: boolean;
  dimensions: Dimensions;
  heightNominal: boolean;
  dimensionsSource: DimensionSource | null;
};

/** A scraped candidate, ready to be staged. */
export type ProductRecord = {
  id: string;
  source: string;
  externalId: string;
  url: string;
  title: string;
  brand: string | null;
  description: string | null;
  category: string | null;
  searchTerms: string;
  fromPage: boolean;
  images: string[];
  variants: VariantRecord[];
};

export type PublishedImage = {
  key: string;
  thumbnailKey: string;
  widthPx: number;
  heightPx: number;
};

export type PublishedVariant = {
  id: string;
  title: string | null;
  sku: string | null;
  priceCents: number | null;
  compareAtCents: number | null;
  currency: string;
  inStock: boolean;
  widthCm: number;
  depthCm: number;
  heightCm: number;
  heightNominal: boolean;
  /** False once the store stops offering it. Kept so saved homes that use it still open. */
  active: boolean;
};

/** The version of a product that passed the publication gate. */
export type PublishedProduct = {
  url: string;
  title: string;
  brand: string | null;
  description: string;
  category: string;
  images: PublishedImage[];
  variants: PublishedVariant[];
};

export const noDimensions = (): Dimensions => ({ widthCm: null, depthCm: null, heightCm: null });
export const hasAnyDimension = (d: Dimensions) => d.widthCm !== null || d.depthCm !== null || d.heightCm !== null;
export const isComplete = (d: Dimensions) => d.widthCm !== null && d.depthCm !== null && d.heightCm !== null;

/** Fills each direction from the first size that has it. */
export function mergeDimensions(...sizes: (Dimensions | null | undefined)[]): Dimensions {
  const merged = noDimensions();
  for (const size of sizes) {
    merged.widthCm ??= size?.widthCm ?? null;
    merged.depthCm ??= size?.depthCm ?? null;
    merged.heightCm ??= size?.heightCm ?? null;
  }
  return merged;
}

export const message = (error: unknown) => (error instanceof Error ? error.message : String(error));
