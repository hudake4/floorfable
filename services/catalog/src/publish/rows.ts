import type { PublishedProduct } from "../types.ts";

export type ProductRow = {
  id: string;
  url: string;
  title: string;
  brand: string | null;
  description: string | null;
  category: string | null;
  published: PublishedProduct | null;
};

export type VariantRow = {
  id: string;
  product_id: string;
  title: string | null;
  sku: string | null;
  price_cents: string | null;
  compare_at_cents: string | null;
  currency: string;
  in_stock: boolean;
  width_cm: number | null;
  depth_cm: number | null;
  height_cm: number | null;
  height_nominal: boolean;
};

export type ImageRow = {
  product_id: string;
  storage_key: string;
  thumbnail_key: string;
  width_px: number;
  height_px: number;
  active: boolean;
};
