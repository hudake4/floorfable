import type { z } from "zod";

import { DEFAULT_LIMIT, listQuerySchema } from "../contract.ts";
import type { ListQuery } from "../contract.ts";
import type { ProductQuery } from "../read/types.ts";
import { ROOMS } from "../rooms.ts";
import { CATEGORIES } from "../taxonomy/categories.ts";
import { GROUPS } from "../taxonomy/describe.ts";
import { ApiError } from "./api-error.ts";

type Choice = { given: readonly string[] | undefined; known: readonly string[]; help: string };

export function parseQuery({ searchParams }: URL): ProductQuery {
  const names = [...searchParams.keys()];
  const repeated = names.find((name, index) => names.indexOf(name) !== index);
  if (repeated !== undefined) {
    throw new ApiError(400, `${repeated} is given twice. Separate several values with commas.`);
  }
  const { data: asked, error } = listQuerySchema.safeParse(Object.fromEntries(searchParams));
  if (!asked) {
    throw new ApiError(400, error.issues.map((issue) => describeIssue(issue)).join("; "));
  }
  assertChoicesKnown(asked);
  return {
    categories: categoriesFor(asked),
    sources: asked.source,
    search: asked.q,
    currency: asked.currency,
    minPriceCents: toCents(asked.minPrice),
    maxPriceCents: toCents(asked.maxPrice),
    maxWidthCm: asked.maxWidth,
    maxDepthCm: asked.maxDepth,
    maxHeightCm: asked.maxHeight,
    inStock: asked.inStock,
    sort: asked.sort ?? (asked.q === undefined ? "newest" : "relevance"),
    limit: asked.limit ?? DEFAULT_LIMIT,
    offset: asked.offset ?? 0,
  };
}

export function cacheKey(query: ProductQuery): string {
  const given = Object.entries(query).filter(([, value]) => value !== undefined);
  return JSON.stringify(given.toSorted(([one], [other]) => (one < other ? -1 : 1)));
}

function describeIssue(issue: z.core.$ZodIssue): string {
  return issue.code === "unrecognized_keys"
    ? `Unknown option: ${issue.keys.join(", ")}`
    : `${issue.path.join(".")}: ${issue.message}`;
}

function assertChoicesKnown({ group, room, category }: ListQuery): void {
  assertKnown("group", { given: group, known: GROUPS, help: `Choose from ${GROUPS.join(", ")}.` });
  assertKnown("room", { given: room, known: ROOMS, help: `Choose from ${ROOMS.join(", ")}.` });
  assertKnown("category", {
    given: category,
    known: CATEGORIES.map(({ slug }) => slug),
    help: "See /v1/categories.",
  });
}

function assertKnown(name: string, { given = [], known, help }: Choice): void {
  const unknown = given.filter((value) => !known.includes(value));
  if (unknown.length > 0) {
    throw new ApiError(400, `Unknown ${name}: ${unknown.join(", ")}. ${help}`);
  }
}

function categoriesFor({ category, group, room }: ListQuery): string[] | undefined {
  if (!category && !group && !room) {
    return undefined;
  }
  return CATEGORIES.filter(
    (candidate) =>
      (category?.includes(candidate.slug) ?? true) &&
      (group?.includes(candidate.group) ?? true) &&
      (room === undefined || candidate.rooms.some((kind) => room.includes(kind))),
  ).map(({ slug }) => slug);
}

function toCents(price: number | undefined): number | undefined {
  return price === undefined ? undefined : Math.round(price * 100);
}
