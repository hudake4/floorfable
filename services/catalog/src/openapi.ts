import { z } from "zod";

import {
  categoriesSchema,
  errorSchema,
  listQuerySchema,
  productListSchema,
  productResponseSchema,
  refreshSchema,
  sourcesSchema,
} from "./contract.ts";

type Json = Record<string, unknown>;

const NOTHING_CHANGED = { description: "Nothing changed since the ETag you sent." };
const FAILURES = {
  400: answer("Error", "The request isn't right."),
  401: answer("Error", "The token is missing or wrong."),
};

export function buildOpenApi(): Json {
  return {
    openapi: "3.1.0",
    info: {
      title: "Floorfable furniture catalog",
      version: "1.0.0",
      description: "Published furniture with stored pictures and full sizes. Answers can be up to a few minutes old.",
    },
    security: [{ token: [] }],
    paths: {
      "/v1/products": { get: describeSearch() },
      "/v1/products/{id}": { get: describeProduct() },
      "/v1/categories": {
        get: {
          summary: "Categories and how many products each has",
          responses: { 200: answer("Categories", "Every category."), ...FAILURES },
        },
      },
      "/v1/sources": {
        get: {
          summary: "Stores, their last run and their coverage",
          responses: { 200: answer("Sources", "Every store."), ...FAILURES },
        },
      },
      "/v1/refresh": { post: describeRefresh() },
    },
    components: {
      securitySchemes: { token: { type: "http", scheme: "bearer" } },
      schemas: {
        ProductList: toSchema(productListSchema),
        ProductResponse: toSchema(productResponseSchema),
        Categories: toSchema(categoriesSchema),
        Sources: toSchema(sourcesSchema),
        Refresh: toSchema(refreshSchema),
        Error: toSchema(errorSchema),
      },
    },
  };
}

function describeSearch(): Json {
  const query = toSchema(listQuerySchema, "input");
  return {
    summary: "Search published furniture",
    description: "Size, price and stock filters are judged together, against each option by itself.",
    parameters: Object.entries(query.properties ?? {}).map(([name, property]) => {
      const { description, ...schema } = typeof property === "boolean" ? {} : property;
      return { name, in: "query", required: false, description, schema };
    }),
    responses: { 200: answer("ProductList", "Matching products."), 304: NOTHING_CHANGED, ...FAILURES },
  };
}

function describeProduct(): Json {
  return {
    summary: "One product, even after it is delisted",
    parameters: [{ name: "id", in: "path", required: true, schema: { type: "string" } }],
    responses: {
      200: answer("ProductResponse", "The product."),
      304: NOTHING_CHANGED,
      404: answer("Error", "It was never published."),
      ...FAILURES,
    },
  };
}

function describeRefresh(): Json {
  const schema = { type: "object", properties: { source: { type: "string" } }, additionalProperties: false };
  return {
    summary: "Ask the workers to read a store soon",
    requestBody: { required: false, content: { "application/json": { schema } } },
    responses: {
      202: answer("Refresh", "The stores that were lined up."),
      404: answer("Error", "No such store."),
      ...FAILURES,
    },
  };
}

function answer(schema: string, description: string): Json {
  return {
    description,
    content: { "application/json": { schema: { $ref: `#/components/schemas/${schema}` } } },
  };
}

function toSchema(schema: z.ZodType, io: "input" | "output" = "output"): z.core.JSONSchema.BaseSchema {
  const { $schema: _, ...rest } = z.toJSONSchema(schema, { io, unrepresentable: "any" });
  return rest;
}
