import type { PublishedProduct } from "../types.ts";

export type SortOrder = "relevance" | "newest" | "price_asc" | "price_desc" | "name";

export type ProductQuery = {
  categories?: readonly string[] | undefined;
  sources?: readonly string[] | undefined;
  search?: string | undefined;
  currency?: string | undefined;
  minPriceCents?: number | undefined;
  maxPriceCents?: number | undefined;
  maxWidthCm?: number | undefined;
  maxDepthCm?: number | undefined;
  maxHeightCm?: number | undefined;
  inStock?: boolean | undefined;
  sort: SortOrder;
  limit: number;
  offset: number;
};

export type StoredProduct = {
  id: string;
  source: string;
  listed: boolean;
  published: PublishedProduct;
  firstSeenAt: Date;
  updatedAt: Date;
};

export type FoundProduct = { matchingVariantIds: string[] } & StoredProduct;

export type FoundProducts = { items: FoundProduct[]; total: number };

export type LastRun = {
  startedAt: string;
  finishedAt: string | null;
  status: "running" | "success" | "partial" | "failed";
  seen: number;
  saved: number;
  skipped: number;
  archived: number;
  sized: number;
  error: string | null;
};

export type SourceStatus = {
  id: string;
  name: string;
  type: string;
  base_url: string;
  enabled: boolean;
  running: boolean;
  next_run_at: Date;
  last_success_at: Date | null;
  last_run: LastRun | null;
  states: Partial<Record<string, number>>;
  reasons: Record<string, number>;
};

export type CatalogReader = {
  ping: () => Promise<void>;
  query: (query: ProductQuery) => Promise<FoundProducts>;
  get: (id: string) => Promise<StoredProduct | null>;
  categoryCounts: () => Promise<Map<string, number>>;
  sources: () => Promise<SourceStatus[]>;
  requestRefresh: (sourceId?: string) => Promise<string[]>;
};
