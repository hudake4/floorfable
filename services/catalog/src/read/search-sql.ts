import type { ProductQuery, SortOrder } from "./types.ts";

export type SearchSql = { count: string; countValues: unknown[]; page: string; pageValues: unknown[] };

type Condition = readonly [value: unknown, toSql: (parameter: string) => string];

const ORDER: Readonly<Record<SortOrder, string>> = {
  relevance: "rank DESC, p.first_seen_at DESC, p.id",
  newest: "p.first_seen_at DESC, p.id",
  price_asc: "m.min_price ASC NULLS LAST, p.id",
  price_desc: "m.max_price DESC NULLS LAST, p.id",
  name: "lower(p.title), p.id",
};

export function searchSql(query: ProductQuery): SearchSql {
  const values: unknown[] = [];
  const addValue = (value: unknown): string => `$${values.push(value)}`;
  const toSql = (conditions: readonly Condition[]): string[] =>
    conditions.filter(([value]) => value !== undefined).map(([value, render]) => render(addValue(value)));

  const product = ["p.state = 'published'", ...toSql(productConditions(query))];
  const variant = ["v.product_id = p.id", "v.active", "v.placeable", ...toSql(variantConditions(query))];
  const words = query.search === undefined ? null : `websearch_to_tsquery('english', ${addValue(query.search)})`;
  const matches = words === null ? product : [...product, `p.search @@ ${words}`];
  const rank = words === null ? "0" : `ts_rank(p.search, ${words})`;
  const from = `FROM products p JOIN LATERAL (
      SELECT array_agg(v.id ORDER BY v.position) AS ids, min(v.price_cents) AS min_price, max(v.price_cents) AS max_price
      FROM product_variants v WHERE ${variant.join(" AND ")}
    ) m ON m.ids IS NOT NULL WHERE ${matches.join(" AND ")}`;
  const countValues = [...values];
  const paging = `LIMIT ${addValue(query.limit)} OFFSET ${addValue(query.offset)}`;
  return {
    count: `SELECT count(*)::int AS total ${from}`,
    countValues,
    page: `SELECT p.id, p.source_id, p.state, p.published, p.first_seen_at, p.updated_at, m.ids, ${rank} AS rank ${from} ORDER BY ${ORDER[query.sort]} ${paging}`,
    pageValues: values,
  };
}

function productConditions({ categories, sources }: ProductQuery): Condition[] {
  return [
    [categories, (parameter) => `p.category = ANY(${parameter})`],
    [sources, (parameter) => `p.source_id = ANY(${parameter})`],
  ];
}

function variantConditions(query: ProductQuery): Condition[] {
  return [
    [query.currency, (parameter) => `v.currency = ${parameter}`],
    [query.minPriceCents, (parameter) => `v.price_cents >= ${parameter}`],
    [query.maxPriceCents, (parameter) => `v.price_cents <= ${parameter}`],
    [query.maxWidthCm, (parameter) => `v.width_cm <= ${parameter}`],
    [query.maxDepthCm, (parameter) => `v.depth_cm <= ${parameter}`],
    [query.maxHeightCm, (parameter) => `v.height_cm <= ${parameter}`],
    [query.inStock, (parameter) => `v.in_stock = ${parameter}`],
  ];
}
