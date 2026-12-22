import { z } from "zod";

/**
 * What the API promises its callers. The app's client reads answers with these same schemas and `openapi.json` is made
 * from them, so there is one description of the contract. This file imports nothing else from the service on purpose.
 */

export const MAX_LIMIT = 100;
export const DEFAULT_LIMIT = 24;
export const MAX_OFFSET = 10_000;

/** Sizes as a person would say them. */
export const dimensionsSchema = z.object({
  widthCm: z.number().positive().describe("Left to right, seen from the front. For beds and chaises, the narrow side."),
  depthCm: z.number().positive().describe("Front to back. For beds and chaises, head to foot."),
  heightCm: z.number().positive().describe("Overall, from the floor up."),
  heightIsNominal: z.boolean().describe("True when a flat item's thickness wasn't stated and a stand-in was used."),
});

/** The same size as the 3D scene wants it: metres, with y up, matching `src/lib/plan/build.ts` in the app. */
export const sceneSizeSchema = z.object({
  x: z.number().positive().describe("Width in metres."),
  y: z.number().positive().describe("Height in metres."),
  z: z.number().positive().describe("Depth in metres. The front faces +z."),
});

export const imageSchema = z.object({
  url: z.url().describe("Our own copy, up to 1600 pixels on its longer side. Safe to load into WebGL."),
  thumbnailUrl: z.url(),
  widthPx: z.number().int().positive(),
  heightPx: z.number().int().positive(),
});

export const variantSchema = z.object({
  id: z.string(),
  title: z.string().nullable().describe("What sets this option apart. Null when there is only one."),
  sku: z.string().nullable(),
  price: z.number().positive().nullable().describe("In major units, such as dollars. Null when the store shows none."),
  compareAtPrice: z.number().positive().nullable(),
  currency: z.string().length(3),
  inStock: z.boolean(),
  discontinued: z.boolean().describe("The store no longer offers it. Kept so that saved homes still open."),
  dimensions: dimensionsSchema,
  sceneSize: sceneSizeSchema,
});

export const productSchema = z.object({
  id: z.string(),
  source: z.string(),
  status: z.enum(["available", "delisted"]).describe("Delisted products are only ever returned by id."),
  url: z.url(),
  title: z.string().min(1),
  brand: z.string().nullable(),
  description: z.string().min(1),
  category: z.object({ slug: z.string(), label: z.string(), group: z.string(), rooms: z.array(z.string()) }),
  images: z.array(imageSchema).min(1),
  variants: z.array(variantSchema).min(1),
  firstSeenAt: z.iso.datetime(),
  updatedAt: z.iso.datetime(),
});

export const listedProductSchema = productSchema.extend({
  price: z
    .object({ min: z.number(), max: z.number(), currency: z.string() })
    .nullable()
    .describe("Across the options that match the filters."),
  matchingVariantIds: z
    .array(z.string())
    .min(1)
    .describe("The options that satisfy every size, price and stock filter by themselves."),
});

export const productListSchema = z.object({
  items: z.array(listedProductSchema),
  total: z.number().int(),
  limit: z.number().int(),
  offset: z.number().int(),
});
export const productResponseSchema = z.object({ product: productSchema });

export const categoriesSchema = z.object({
  categories: z.array(
    z.object({
      slug: z.string(),
      label: z.string(),
      group: z.string(),
      rooms: z.array(z.string()),
      count: z.number().int(),
    }),
  ),
  groups: z.array(z.object({ slug: z.string(), label: z.string(), count: z.number().int() })),
});

export const runSchema = z.object({
  startedAt: z.iso.datetime(),
  finishedAt: z.iso.datetime().nullable(),
  status: z.enum(["running", "success", "partial", "failed"]),
  seen: z.number().int(),
  saved: z.number().int(),
  skipped: z.number().int(),
  archived: z.number().int(),
  sized: z.number().int(),
  error: z.string().nullable(),
});

export const sourcesSchema = z.object({
  sources: z.array(
    z.object({
      id: z.string(),
      name: z.string(),
      type: z.string(),
      baseUrl: z.string(),
      enabled: z.boolean(),
      running: z.boolean(),
      nextRunAt: z.iso.datetime().nullable(),
      lastSuccessAt: z.iso.datetime().nullable(),
      lastRun: runSchema.nullable(),
      coverage: z.object({
        published: z.number().int(),
        staged: z.number().int(),
        archived: z.number().int(),
        stagedBecause: z
          .record(z.string(), z.number().int())
          .describe("How many staged products lack each thing. One product can lack several."),
      }),
    }),
  ),
});

export const refreshSchema = z.object({ queued: z.array(z.string()) });
export const errorSchema = z.object({ error: z.string() });

export type Product = z.infer<typeof productSchema>;
export type ListedProduct = z.infer<typeof listedProductSchema>;
export type ProductVariant = z.infer<typeof variantSchema>;
export type ProductList = z.infer<typeof productListSchema>;
export type Categories = z.infer<typeof categoriesSchema>;
export type Sources = z.infer<typeof sourcesSchema>;

// ---- What callers may ask ----

const flag = z.enum(["true", "false", "1", "0"]).transform((v) => v === "true" || v === "1");
const amount = z
  .string()
  .regex(/^\d{1,9}(\.\d+)?$/, "Use a positive number")
  .transform(Number);
const whole = z
  .string()
  .regex(/^\d{1,9}$/, "Use a whole number")
  .transform(Number);
const list = z
  .string()
  .transform((v) =>
    [
      ...new Set(
        v
          .split(",")
          .map((s) => s.trim())
          .filter(Boolean),
      ),
    ].sort(),
  )
  .pipe(z.array(z.string()).min(1, "Name at least one, or leave it out").max(50));

export const listQuerySchema = z
  .object({
    category: list.describe("Category slugs, separated by commas."),
    group: list,
    room: list.describe("Room kinds, the same as in a floor plan."),
    source: list,
    q: z
      .string()
      .trim()
      .min(1, "Say what to search for, or leave it out")
      .max(100)
      .describe("Words to look for. Quotes, OR and - work."),
    minPrice: amount,
    maxPrice: amount,
    maxWidth: amount.describe("In centimetres."),
    maxDepth: amount.describe("In centimetres."),
    maxHeight: amount.describe("In centimetres."),
    inStock: flag,
    currency: z
      .string()
      .length(3)
      .transform((v) => v.toUpperCase()),
    sort: z.enum(["relevance", "newest", "price_asc", "price_desc", "name"]),
    limit: whole.pipe(z.number().int().min(1).max(MAX_LIMIT)),
    offset: whole.pipe(z.number().int().max(MAX_OFFSET)),
  })
  .partial()
  .strict();

export type ListQuery = z.infer<typeof listQuerySchema>;
