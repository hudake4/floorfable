import type { Category } from "../types.ts";
import { categoryBySlug } from "./describe.ts";
import { NOT_FURNITURE_TITLE, NOT_FURNITURE_TYPE, OUTDOOR, RULES } from "./rules.ts";

export type Classifiable = {
  title: string;
  productType?: string | null | undefined;
  breadcrumbs?: readonly string[] | undefined;
};

export type Classification = Category | "not-furniture" | null;

const OUTDOORS = new Map([
  ["sofa", "outdoor-sofa"],
  ["loveseat", "outdoor-sofa"],
  ["sectional", "outdoor-sofa"],
  ["bench", "outdoor-sofa"],
  ["armchair", "outdoor-chair"],
  ["recliner", "outdoor-chair"],
  ["dining-chair", "outdoor-chair"],
  ["chaise-lounge", "outdoor-chair"],
  ["coffee-table", "outdoor-table"],
  ["side-table", "outdoor-table"],
  ["dining-table", "outdoor-table"],
  ["console-table", "outdoor-table"],
  ["table", "outdoor-table"],
]);

const EXTRAS = /\s(?:with|in|for|by|and|plus|w\/|[-–—+&|,:])\s|[|,+:]/u;

export function classify({ title, productType, breadcrumbs = [] }: Classifiable): Classification {
  const type = productType ?? "";
  if (NOT_FURNITURE_TITLE.test(partsOf(title)[0] ?? title) || NOT_FURNITURE_TYPE.test(type)) {
    return "not-furniture";
  }
  const said = [title, type, ...breadcrumbs];
  const slug = firstMatch([title, type, ...breadcrumbs.toReversed()]) ?? chaiseIn(said);
  if (slug === null) {
    return null;
  }
  const outdoors = said.some((text) => OUTDOOR.test(text)) ? OUTDOORS.get(slug) : undefined;
  return categoryBySlug(outdoors ?? slug);
}

function firstMatch(texts: readonly string[]): string | null {
  for (const text of texts) {
    for (const part of partsOf(text.toLowerCase())) {
      const slug = matchName(tidy(part));
      if (slug !== null) {
        return slug;
      }
    }
  }
  return null;
}

function chaiseIn(texts: readonly string[]): string | null {
  return texts.some((text) => /\bchaises?\b/iu.test(text)) ? "chaise-lounge" : null;
}

function matchName(name: string): string | null {
  let best: { slug: string | null; end: number } = { slug: null, end: -1 };
  for (const { slug, pattern } of RULES) {
    const end = lastEnd(name, pattern);
    if (end > best.end) {
      best = { slug, end };
    }
  }
  return best.slug;
}

function lastEnd(name: string, pattern: RegExp): number {
  const last = [...name.matchAll(pattern)].at(-1);
  return last ? last.index + last[0].length : -1;
}

function partsOf(name: string): string[] {
  const [main = ""] = name.split(/\sfor\s/iu);
  return main
    .replaceAll("_", " ")
    .split(EXTRAS)
    .filter((part) => part.trim().length > 0);
}

function tidy(text: string): string {
  return text
    .replaceAll(/[_\-–—/&()]+/gu, " ")
    .replaceAll(/\s+/gu, " ")
    .trim();
}
