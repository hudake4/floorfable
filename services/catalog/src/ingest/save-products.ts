import type { Client, Pool } from "../database.ts";
import { PARSER_VERSION } from "../dimensions/parse.ts";
import { inTurn } from "../in-turn.ts";
import { applyGate } from "../publish/gate.ts";
import type { ProductRecord } from "../types.ts";
import { whileLeased } from "./leases.ts";
import { saveImages } from "./save-images.ts";
import type { Lease } from "./types.ts";

const KEEPS_PAGE_SIZE =
  "(product_variants.from_page AND NOT excluded.from_page AND num_nulls(excluded.width_cm, excluded.depth_cm, excluded.height_cm) > 0)";
const SIZE_COLUMNS = [
  "width_cm",
  "depth_cm",
  "height_cm",
  "height_nominal",
  "dimensions_source",
  "from_page",
  "parser_version",
];
const UPDATED_SIZES = SIZE_COLUMNS.map(
  (column) => `${column} = CASE WHEN ${KEEPS_PAGE_SIZE} THEN product_variants.${column} ELSE excluded.${column} END`,
).join(", ");

export async function saveProducts(pool: Pool, lease: Lease, records: readonly ProductRecord[]): Promise<void> {
  const products = eachOnceInOrder(records);
  if (products.length === 0) {
    return;
  }
  await whileLeased(pool, lease, async (client) => {
    await upsertProducts(client, lease, products);
    await upsertVariants(client, products);
    await inTurn(
      products.filter(({ images }) => images.length > 0),
      async ({ id, images }) => saveImages(client, id, images),
    );
    await applyGate(
      client,
      products.map(({ id }) => id),
    );
  });
}

function eachOnceInOrder(records: readonly ProductRecord[]): ProductRecord[] {
  const byId = new Map(records.map((record) => [record.id, record]));
  return [...byId.values()].toSorted((one, other) => (one.id < other.id ? -1 : 1));
}

async function upsertProducts(client: Client, lease: Lease, products: readonly ProductRecord[]): Promise<void> {
  await client.query(
    `INSERT INTO products (id, source_id, external_id, url, title, brand, description, category, search_terms, last_seen_run, detail_checked_at, detail_parser_version)
     SELECT r.id, $2, r."externalId", r.url, r.title, r.brand, r.description, r.category, r."searchTerms", $3,
       CASE WHEN r."fromPage" THEN now() END, CASE WHEN r."fromPage" THEN $4::int END
     FROM jsonb_to_recordset($1::jsonb) AS r(id text, "externalId" text, url text, title text, brand text, description text, category text, "searchTerms" text, "fromPage" boolean)
     ORDER BY r.id
     ON CONFLICT (id) DO UPDATE SET url = excluded.url, title = excluded.title, brand = excluded.brand,
       description = coalesce(excluded.description, products.description),
       category = excluded.category, search_terms = excluded.search_terms, last_seen_run = excluded.last_seen_run, last_seen_at = now(),
       detail_checked_at = coalesce(excluded.detail_checked_at, products.detail_checked_at),
       detail_parser_version = coalesce(excluded.detail_parser_version, products.detail_parser_version),
       state = CASE WHEN products.state = 'archived' THEN 'staged' ELSE products.state END`,
    [JSON.stringify(products), lease.sourceId, lease.runId, PARSER_VERSION],
  );
}

async function upsertVariants(client: Client, products: readonly ProductRecord[]): Promise<void> {
  const variants = products.flatMap((product) =>
    product.variants.map((variant, position) => ({
      ...variant,
      ...variant.dimensions,
      productId: product.id,
      position,
      fromPage: product.fromPage && variant.dimensionsSource !== null,
    })),
  );
  await client.query("UPDATE product_variants SET active = false WHERE product_id = ANY($1) AND NOT id = ANY($2)", [
    products.map(({ id }) => id),
    variants.map(({ id }) => id),
  ]);
  await client.query(
    `INSERT INTO product_variants (id, product_id, external_id, position, title, sku, price_cents, compare_at_cents, currency, in_stock,
       width_cm, depth_cm, height_cm, height_nominal, dimensions_source, from_page, parser_version)
     SELECT v.id, v."productId", v."externalId", v.position, v.title, v.sku, v."priceCents", v."compareAtCents", v.currency, v."inStock",
       v."widthCm", v."depthCm", v."heightCm", v."heightNominal", v."dimensionsSource", v."fromPage", $2
     FROM jsonb_to_recordset($1::jsonb) AS v(id text, "productId" text, "externalId" text, position int, title text, sku text, "priceCents" bigint, "compareAtCents" bigint,
       currency text, "inStock" boolean, "widthCm" float8, "depthCm" float8, "heightCm" float8, "heightNominal" boolean, "dimensionsSource" text, "fromPage" boolean)
     ON CONFLICT (id) DO UPDATE SET position = excluded.position, title = excluded.title, sku = excluded.sku, price_cents = excluded.price_cents,
       compare_at_cents = excluded.compare_at_cents, currency = excluded.currency, in_stock = excluded.in_stock, active = true,
       ${UPDATED_SIZES}`,
    [JSON.stringify(variants), PARSER_VERSION],
  );
}
