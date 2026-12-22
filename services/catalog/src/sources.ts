import { readFile } from "node:fs/promises";

import { z } from "zod";

import { message } from "./message.ts";

export const sourceSchema = z
  .object({
    id: z.string().regex(/^[a-z0-9][a-z0-9-]*$/u, "Use lower-case letters, numbers and dashes"),
    name: z.string().min(1),
    type: z.enum(["shopify", "sitemap"]),
    baseUrl: z.url().refine((url) => /^https?:$/u.test(new URL(url).protocol), "Use an http or https address"),
    enabled: z.boolean().default(true),
    imageRightsConfirmed: z.boolean().default(false),
    currency: z.string().length(3).default("USD"),
    defaultUnit: z.enum(["in", "cm"]).default("in"),
    detailPages: z.boolean().default(false),
    maxDetailPages: z.number().int().min(0).max(5000).default(150),
    sitemaps: z.array(z.url()).optional(),
    productUrlPattern: z.string().refine(isPattern, "Not a valid regular expression").optional(),
    maxPages: z.number().int().min(1).max(50_000).default(2000),
  })
  .strict();

export type Source = z.infer<typeof sourceSchema>;

export function parseSources(json: unknown): Source[] {
  const sources = z.array(sourceSchema).parse(json);
  const ids = new Set<string>();
  for (const { id } of sources) {
    if (ids.has(id)) {
      throw new Error(`Two stores share the id "${id}". Each needs its own.`);
    }
    ids.add(id);
  }
  return sources;
}

export async function loadSources(file: string | URL): Promise<Source[]> {
  const json = await readJson(file);
  try {
    return parseSources(json);
  } catch (error) {
    if (error instanceof z.ZodError) {
      throw new TypeError(`${String(file)} isn't right:\n${z.prettifyError(error)}`, { cause: error });
    }
    throw error;
  }
}

async function readJson(file: string | URL): Promise<unknown> {
  try {
    const text = await readFile(file, "utf8");
    return JSON.parse(text);
  } catch (error) {
    throw new Error(`Couldn't read the list of stores at ${String(file)}: ${message(error)}`, { cause: error });
  }
}

function isPattern(pattern: string): boolean {
  try {
    return new RegExp(pattern, "u") instanceof RegExp;
  } catch {
    return false;
  }
}
