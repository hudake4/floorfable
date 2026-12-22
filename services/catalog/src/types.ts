import type { Room } from "./rooms.ts";
import type { Dimensions, DimensionSource } from "./size.ts";

export type Group = "seating" | "tables" | "beds" | "storage" | "kitchen-bath" | "outdoor" | "decor";

export type Category = {
  slug: string;
  label: string;
  group: Group;
  rooms: readonly Room[];
  synonyms: readonly string[];
};

export type RawVariant = {
  externalId?: string | null | undefined;
  title: string | null;
  sku?: string | null | undefined;
  price?: number | string | null | undefined;
  compareAtPrice?: number | string | null | undefined;
  currency?: string | null | undefined;
  available?: boolean | null | undefined;
  dimensions?: Dimensions | null | undefined;
};

export type RawProduct = {
  externalId: string;
  url: string;
  title: string;
  brand?: string | null | undefined;
  description?: string | null | undefined;
  sizeText?: string | null | undefined;
  productType?: string | null | undefined;
  breadcrumbs?: string[] | undefined;
  images: string[];
  variants: RawVariant[];
  dimensions?: Dimensions | null | undefined;
  fromPage?: boolean | undefined;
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
  active: boolean;
};

export type PublishedProduct = {
  url: string;
  title: string;
  brand: string | null;
  description: string;
  category: string;
  images: PublishedImage[];
  variants: PublishedVariant[];
};
