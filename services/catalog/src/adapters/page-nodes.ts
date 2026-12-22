import { isNode, listOf } from "../json-ld.ts";
import type { JsonNode } from "../json-ld.ts";

export function nodesOf(value: unknown): JsonNode[] {
  return listOf(value).filter((entry) => isNode(entry));
}

export function hasType(node: JsonNode, ...wanted: readonly string[]): boolean {
  return listOf(node["@type"]).some((type) => wanted.includes(String(type).toLowerCase()));
}

export function textIn(value: unknown): string | null {
  if (typeof value === "string") {
    const text = value.trim();
    return text.length > 0 ? text : null;
  }
  if (typeof value === "number") {
    return String(value);
  }
  return isNode(value) ? textIn(value.name) : null;
}

export function imagesIn(value: unknown): string[] {
  return listOf(value).flatMap((entry) => {
    if (typeof entry === "string") {
      return [entry];
    }
    return isNode(entry) ? imagesIn(entry.url ?? entry.contentUrl) : [];
  });
}
