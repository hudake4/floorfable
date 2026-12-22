import { hasText } from "./has-text.ts";
import { matchesPattern } from "./robots-pattern.ts";

type Rule = { allow: boolean; path: string };
type AgentGroup = { agents: string[]; rules: Rule[]; delayMs: number | null };
type Line = { field: string; value: string };

const MAX_CRAWL_DELAY_MS = 30_000;

export class Robots {
  static readonly allowAll = new Robots([], 0);
  static readonly denyAll = new Robots([{ allow: false, path: "/" }], 0);

  readonly crawlDelayMs: number;
  private readonly rules: readonly Rule[];

  constructor(rules: readonly Rule[], crawlDelayMs: number) {
    this.rules = rules;
    this.crawlDelayMs = crawlDelayMs;
  }

  static parse(text: string, product: string): Robots {
    const groups = readGroups(text);
    const wanted = closestAgent(groups, product.toLowerCase());
    const chosen = groups.filter(({ agents }) => agents.includes(wanted));
    const delayMs = chosen.map((group) => group.delayMs).find((delay) => delay !== null) ?? 0;
    return new Robots(
      chosen.flatMap(({ rules }) => rules),
      Math.min(delayMs, MAX_CRAWL_DELAY_MS),
    );
  }

  allows(pathAndQuery: string): boolean {
    let winner: Rule | null = null;
    for (const rule of this.rules) {
      if ((winner === null || beats(rule, winner)) && matchesPattern(rule.path, pathAndQuery)) {
        winner = rule;
      }
    }
    return winner?.allow ?? true;
  }
}

function beats(rule: Rule, winner: Rule): boolean {
  return rule.path.length > winner.path.length || (rule.path.length === winner.path.length && rule.allow);
}

function closestAgent(groups: readonly AgentGroup[], us: string): string {
  const names = groups.flatMap(({ agents }) => agents).filter((agent) => agent !== "*" && us.startsWith(agent));
  const longest = Math.max(0, ...names.map((name) => name.length));
  return longest > 0 ? us.slice(0, longest) : "*";
}

function readGroups(text: string): AgentGroup[] {
  const groups: AgentGroup[] = [];
  let previousField = "";
  for (const { field, value } of readLines(text)) {
    if (field === "user-agent") {
      if (previousField !== "user-agent") {
        groups.push({ agents: [], rules: [], delayMs: null });
      }
      groups.at(-1)?.agents.push(agentName(value));
    } else {
      applyLine(groups.at(-1), { field, value });
    }
    previousField = field;
  }
  return groups;
}

function readLines(text: string): Line[] {
  const lines = text.replace(/^﻿/u, "").split(/\r\n?|\n/u);
  return lines.flatMap((line) => {
    const [name = "", ...rest] = line.replace(/#.*/u, "").split(":");
    const field = name.trim().toLowerCase();
    return ["user-agent", "allow", "disallow", "crawl-delay"].includes(field)
      ? [{ field, value: rest.join(":").trim() }]
      : [];
  });
}

function agentName(value: string): string {
  return value === "*" ? "*" : (/^[a-z_-]+/iu.exec(value)?.[0] ?? "").toLowerCase();
}

function applyLine(group: AgentGroup | undefined, { field, value }: Line): void {
  if (!group || !hasText(value)) {
    return;
  }
  if (field === "crawl-delay") {
    const seconds = Number(value);
    if (Number.isFinite(seconds) && seconds >= 0) {
      group.delayMs = seconds * 1000;
    }
    return;
  }
  group.rules.push({
    allow: field === "allow",
    path: value.startsWith("*") ? value : value.replace(/^\/?/u, "/"),
  });
}
