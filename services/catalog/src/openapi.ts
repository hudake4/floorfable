import { z } from "zod";

import * as contract from "./contract.ts";

/** Builds the OpenAPI description of the API from the same schemas the service and the app use. */

const ref = (name: string) => ({ $ref: `#/components/schemas/${name}` });
const body = (name: string, description: string) => ({
  description,
  content: { "application/json": { schema: ref(name) } },
});
const failures = {
  400: body("Error", "The request isn't right."),
  401: body("Error", "The token is missing or wrong."),
};

const toSchema = (schema: z.ZodType, io: "input" | "output" = "output") => {
  const { $schema: _, ...rest } = z.toJSONSchema(schema, { io, unrepresentable: "any" });
  return rest;
};

export function buildOpenApi() {
  const query = toSchema(contract.listQuerySchema, "input") as { properties: Record<string, { description?: string }> };
  return {
    openapi: "3.1.0",
    info: {
      title: "Floorfable furniture catalog",
      version: "1.0.0",
      description: "Published furniture with stored pictures and full sizes. Answers can be up to a few minutes old.",
    },
    security: [{ token: [] }],
    paths: {
      "/v1/products": {
        get: {
          summary: "Search published furniture",
          description: "Size, price and stock filters are judged together, against each option by itself.",
          parameters: Object.entries(query.properties).map(([name, { description, ...schema }]) => ({
            name,
            in: "query",
            required: false,
            description,
            schema,
          })),
          responses: {
            200: body("ProductList", "Matching products."),
            304: { description: "Nothing changed since the ETag you sent." },
            ...failures,
          },
        },
      },
      "/v1/products/{id}": {
        get: {
          summary: "One product, even after it is delisted",
          parameters: [{ name: "id", in: "path", required: true, schema: { type: "string" } }],
          responses: {
            200: body("ProductResponse", "The product."),
            304: { description: "Nothing changed since the ETag you sent." },
            404: body("Error", "It was never published."),
            ...failures,
          },
        },
      },
      "/v1/categories": {
        get: {
          summary: "Categories and how many products each has",
          responses: { 200: body("Categories", "Every category."), ...failures },
        },
      },
      "/v1/sources": {
        get: {
          summary: "Stores, their last run and their coverage",
          responses: { 200: body("Sources", "Every store."), ...failures },
        },
      },
      "/v1/refresh": {
        post: {
          summary: "Ask the workers to read a store soon",
          requestBody: {
            required: false,
            content: {
              "application/json": {
                schema: { type: "object", properties: { source: { type: "string" } }, additionalProperties: false },
              },
            },
          },
          responses: {
            202: body("Refresh", "The stores that were lined up."),
            404: body("Error", "No such store."),
            ...failures,
          },
        },
      },
    },
    components: {
      securitySchemes: { token: { type: "http", scheme: "bearer" } },
      schemas: {
        ProductList: toSchema(contract.productListSchema),
        ProductResponse: toSchema(contract.productResponseSchema),
        Categories: toSchema(contract.categoriesSchema),
        Sources: toSchema(contract.sourcesSchema),
        Refresh: toSchema(contract.refreshSchema),
        Error: toSchema(contract.errorSchema),
      },
    },
  };
}
