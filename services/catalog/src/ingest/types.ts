import type { Dimensions, DimensionSource } from "../size.ts";

export type FinishedStatus = "success" | "partial" | "failed";

export type Lease = { sourceId: string; owner: string; token: string; runId: string };

export type ClaimFilter = { sourceId?: string; evenIfNotDue: boolean };

export type RunCounts = { seen: number; saved: number; skipped: number; archived: number; sized: number };

export type RunOutcome = { status: FinishedStatus; error: string | null; counts: RunCounts };

export type Timing = { refreshMs: number; retryMs: number };

export type VariantForSizing = { id: string; externalId: string; sku: string | null; title: string | null };

export type ProductForSizing = {
  id: string;
  url: string;
  title: string;
  description: string | null;
  category: string | null;
  variants: VariantForSizing[];
};

export type VariantSize = {
  id: string;
  dimensions: Dimensions;
  source: DimensionSource | null;
  heightNominal: boolean;
};

export type Detail = { sizes: VariantSize[]; description: string | null; images: string[] };

export type Suspicion = { minimum: number; share: number };

export type ArchiveOutcome = { archived: number } | { held: number; of: number };
