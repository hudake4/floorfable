import type { Shape } from "../dimensions/shape.ts";
import type { Category, Group } from "../types.ts";
import { CATEGORIES } from "./categories.ts";

export const GROUP_LABELS: Readonly<Record<Group, string>> = {
  seating: "Seating",
  tables: "Tables & desks",
  beds: "Beds",
  storage: "Storage",
  "kitchen-bath": "Kitchen, bath & laundry",
  outdoor: "Outdoor",
  decor: "Rugs, lighting & mirrors",
};

export const GROUPS: readonly Group[] = ["seating", "tables", "beds", "storage", "kitchen-bath", "outdoor", "decor"];

const BY_SLUG = new Map(CATEGORIES.map((category) => [category.slug, category]));

const SHAPES = new Map<string | null, Shape>([
  ["bed", { lengthwise: true }],
  ["mattress", { lengthwise: true }],
  ["chaise-lounge", { lengthwise: true }],
  ["rug", { minHeightCm: 0.2 }],
  ["mirror", { minDepthCm: 0.5 }],
]);

export function categoryBySlug(slug: string): Category | null {
  return BY_SLUG.get(slug) ?? null;
}

export function searchTermsFor({ slug, label, synonyms }: Category): string {
  return [slug.replaceAll("-", " "), label, ...synonyms].join(" ");
}

export function shapeOf(slug: string | null): Shape {
  return SHAPES.get(slug) ?? {};
}
