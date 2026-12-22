-- Stores, and the schedule and lease that decide which worker may read each one.
CREATE TABLE sources (
  id TEXT PRIMARY KEY,
  name TEXT NOT NULL,
  type TEXT NOT NULL,
  base_url TEXT NOT NULL,
  enabled BOOLEAN NOT NULL,
  mirror_images BOOLEAN NOT NULL,
  next_run_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  refresh_requested_at TIMESTAMPTZ,
  failure_streak INTEGER NOT NULL DEFAULT 0,
  shrink_streak INTEGER NOT NULL DEFAULT 0,
  lease_owner TEXT,
  lease_token BIGINT NOT NULL DEFAULT 0,
  lease_expires_at TIMESTAMPTZ
);

CREATE TABLE scrape_runs (
  id BIGINT GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  source_id TEXT NOT NULL REFERENCES sources (id),
  started_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  finished_at TIMESTAMPTZ,
  status TEXT NOT NULL DEFAULT 'running' CHECK (status IN ('running', 'success', 'partial', 'failed')),
  seen INTEGER NOT NULL DEFAULT 0,
  saved INTEGER NOT NULL DEFAULT 0,
  skipped INTEGER NOT NULL DEFAULT 0,
  archived INTEGER NOT NULL DEFAULT 0,
  sized INTEGER NOT NULL DEFAULT 0,
  error TEXT
);
CREATE INDEX scrape_runs_source ON scrape_runs (source_id, id DESC);

-- A scraped candidate. `published` is the last version that passed the gate. It is never cleared, so a home
-- saved with this product in it can still be opened after the store drops it.
CREATE TABLE products (
  id TEXT PRIMARY KEY,
  source_id TEXT NOT NULL REFERENCES sources (id),
  external_id TEXT NOT NULL,
  url TEXT NOT NULL,
  title TEXT NOT NULL,
  brand TEXT,
  description TEXT,
  category TEXT,
  search_terms TEXT NOT NULL DEFAULT '',
  state TEXT NOT NULL DEFAULT 'staged' CHECK (state IN ('staged', 'published', 'archived')),
  staging_reasons TEXT[] NOT NULL DEFAULT '{}',
  published JSONB,
  last_seen_run BIGINT NOT NULL,
  detail_checked_at TIMESTAMPTZ,
  detail_parser_version INTEGER,
  first_seen_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  last_seen_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  published_at TIMESTAMPTZ,
  updated_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  search TSVECTOR GENERATED ALWAYS AS (
    setweight(to_tsvector('english'::regconfig, title), 'A') ||
    setweight(to_tsvector('english'::regconfig, search_terms || ' ' || coalesce(brand, '')), 'B') ||
    setweight(to_tsvector('english'::regconfig, coalesce(description, '')), 'D')
  ) STORED,
  CHECK (state <> 'published' OR (published IS NOT NULL AND description IS NOT NULL AND category IS NOT NULL)),
  UNIQUE (source_id, external_id)
);
CREATE INDEX products_search ON products USING GIN (search);
CREATE INDEX products_state_category ON products (state, category);
CREATE INDEX products_source_state ON products (source_id, state);
CREATE INDEX products_newest ON products (first_seen_at DESC, id) WHERE state = 'published';

-- One physical option. Size, price and stock live together here so filters always judge the same object.
CREATE TABLE product_variants (
  id TEXT PRIMARY KEY,
  product_id TEXT NOT NULL REFERENCES products (id),
  external_id TEXT NOT NULL,
  position INTEGER NOT NULL,
  title TEXT,
  sku TEXT,
  price_cents BIGINT,
  compare_at_cents BIGINT,
  currency TEXT NOT NULL,
  in_stock BOOLEAN NOT NULL,
  width_cm DOUBLE PRECISION,
  depth_cm DOUBLE PRECISION,
  height_cm DOUBLE PRECISION,
  height_nominal BOOLEAN NOT NULL DEFAULT false,
  dimensions_source TEXT,
  -- Whether the size came from the product's own page, which a listing without sizes must not erase.
  from_page BOOLEAN NOT NULL DEFAULT false,
  parser_version INTEGER NOT NULL,
  active BOOLEAN NOT NULL DEFAULT true,
  placeable BOOLEAN GENERATED ALWAYS AS (
    width_cm IS NOT NULL AND depth_cm IS NOT NULL AND height_cm IS NOT NULL
  ) STORED,
  UNIQUE (product_id, external_id)
);
CREATE INDEX product_variants_product ON product_variants (product_id, position);
CREATE INDEX product_variants_size ON product_variants (width_cm, depth_cm, height_cm) WHERE active AND placeable;
CREATE INDEX product_variants_price ON product_variants (price_cents) WHERE active AND placeable;
CREATE INDEX product_variants_stock ON product_variants (in_stock) WHERE active AND placeable;

CREATE TABLE product_images (
  id BIGINT GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  product_id TEXT NOT NULL REFERENCES products (id),
  source_url TEXT NOT NULL,
  position INTEGER NOT NULL,
  active BOOLEAN NOT NULL DEFAULT true,
  status TEXT NOT NULL DEFAULT 'pending' CHECK (status IN ('pending', 'stored', 'failed')),
  storage_key TEXT,
  thumbnail_key TEXT,
  sha256 TEXT,
  mime_type TEXT,
  width_px INTEGER,
  height_px INTEGER,
  attempts INTEGER NOT NULL DEFAULT 0,
  next_attempt_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  error TEXT,
  UNIQUE (product_id, source_url),
  CHECK (status <> 'stored' OR (storage_key IS NOT NULL AND thumbnail_key IS NOT NULL AND sha256 IS NOT NULL AND width_px IS NOT NULL AND height_px IS NOT NULL))
);
CREATE INDEX product_images_pending ON product_images (next_attempt_at) WHERE status = 'pending' AND active;
CREATE INDEX product_images_sha ON product_images (sha256) WHERE status = 'stored';
