import { itemAt } from "./item-at.ts";

export type JsonNode = Readonly<Record<string, unknown>>;

const JSON_LD_BLOCK = /<script\b[^>]*type\s*=\s*["']?application\/ld\+json["']?[^>]*>(?<json>[\s\S]*?)<\/script\s*>/giu;

export function isNode(value: unknown): value is JsonNode {
  return typeof value === "object" && value !== null;
}

export function listOf(value: unknown): readonly unknown[] {
  if (Array.isArray(value)) {
    return value;
  }
  return value === null || value === undefined ? [] : [value];
}

export function extractJsonLd(html: string): JsonNode[] {
  return [...html.matchAll(JSON_LD_BLOCK)].flatMap((block) => flatten(parseBlock(itemAt(block, 1))));
}

function parseBlock(json: string): unknown {
  try {
    return JSON.parse(json.replaceAll(/^\s*<!\[CDATA\[|\]\]>\s*$/gu, "").replaceAll(/\p{Cc}+/gu, " "));
  } catch {
    return null;
  }
}

function flatten(value: unknown): JsonNode[] {
  if (Array.isArray(value)) {
    return value.flatMap((entry) => flatten(entry));
  }
  if (!isNode(value)) {
    return [];
  }
  const graph = value["@graph"];
  return Array.isArray(graph) ? [...flatten(graph), value] : [value];
}
