import type { Categories, Sources } from "../contract.ts";
import type { CatalogReader, LastRun, SourceStatus } from "../read/types.ts";
import { CATEGORIES } from "../taxonomy/categories.ts";
import { GROUP_LABELS, GROUPS } from "../taxonomy/describe.ts";
import type { Group } from "../types.ts";

type SourceSummary = Sources["sources"][number];

export async function describeCategories(store: CatalogReader): Promise<Categories> {
  const counts = await store.categoryCounts();
  const inGroup = new Map<Group, number>();
  for (const { slug, group } of CATEGORIES) {
    inGroup.set(group, (inGroup.get(group) ?? 0) + (counts.get(slug) ?? 0));
  }
  return {
    categories: CATEGORIES.map(({ slug, label, group, rooms }) => ({
      slug,
      label,
      group,
      rooms: [...rooms],
      count: counts.get(slug) ?? 0,
    })),
    groups: GROUPS.map((slug) => ({ slug, label: GROUP_LABELS[slug], count: inGroup.get(slug) ?? 0 })),
  };
}

export async function describeSources(store: CatalogReader): Promise<Sources> {
  const sources = await store.sources();
  return { sources: sources.map((source) => summarize(source)) };
}

function summarize(source: SourceStatus): SourceSummary {
  const { id, name, type, enabled, running, states, reasons } = source;
  return {
    id,
    name,
    type,
    baseUrl: source.base_url,
    enabled,
    running,
    nextRunAt: enabled && !running ? source.next_run_at.toISOString() : null,
    lastSuccessAt: source.last_success_at?.toISOString() ?? null,
    lastRun: source.last_run && summarizeRun(source.last_run),
    coverage: {
      published: states.published ?? 0,
      staged: states.staged ?? 0,
      archived: states.archived ?? 0,
      stagedBecause: reasons,
    },
  };
}

function summarizeRun(run: LastRun): NonNullable<SourceSummary["lastRun"]> {
  return {
    ...run,
    startedAt: toIso(run.startedAt),
    finishedAt: run.finishedAt === null ? null : toIso(run.finishedAt),
  };
}

function toIso(date: string): string {
  return new Date(date).toISOString();
}
