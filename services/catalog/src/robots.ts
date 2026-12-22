/** Reads robots.txt the way RFC 9309 describes. */

const MAX_CRAWL_DELAY_MS = 30_000;

type Rule = {
  allow: boolean;
  path: string;
};

/**
 * Whether a path starts with a pattern, where `*` stands for anything and a final `$` for the end of the path.
 * Taking the earliest place each piece fits is always right, so this never backtracks and a hostile pattern costs nothing.
 */
export function matchesPattern(pattern: string, path: string): boolean {
  const anchored = pattern.endsWith("$");
  const pieces = (anchored ? pattern.slice(0, -1) : pattern).split("*");
  const first = pieces.shift()!;
  if (!path.startsWith(first)) {
    return false;
  }
  if (pieces.length === 0) {
    return !anchored || path.length === first.length;
  }

  let at = first.length;
  const last = anchored ? pieces.pop()! : null;
  for (const piece of pieces) {
    const found = path.indexOf(piece, at);
    if (found === -1) {
      return false;
    }
    at = found + piece.length;
  }
  return last === null || (path.length - last.length >= at && path.endsWith(last));
}

export class Robots {
  private readonly rules: Rule[];
  readonly crawlDelayMs: number;

  constructor(rules: Rule[], crawlDelayMs: number) {
    this.rules = rules;
    this.crawlDelayMs = crawlDelayMs;
  }

  static allowAll = new Robots([], 0);
  static denyAll = new Robots([{ allow: false, path: "/" }], 0);

  /** The rule with the longest matching pattern wins, and an allow beats a disallow of the same length. */
  allows(pathAndQuery: string): boolean {
    let winner: Rule | null = null;
    for (const rule of this.rules) {
      if (
        winner &&
        (rule.path.length < winner.path.length || (rule.path.length === winner.path.length && !rule.allow))
      ) {
        continue;
      }
      if (matchesPattern(rule.path, pathAndQuery)) {
        winner = rule;
      }
    }
    return winner ? winner.allow : true;
  }

  /** `product` is our name in a User-agent line, such as "FloorfableCatalogBot". */
  static parse(text: string, product: string): Robots {
    type Group = { agents: string[]; rules: Rule[]; delay: number | null };
    const groups: Group[] = [];
    let current: Group | null = null;
    let readingAgents = false;

    for (const line of text.replace(/^﻿/, "").split(/\r\n?|\n/)) {
      const [name, ...rest] = line.replace(/#.*/, "").split(":");
      const field = name?.trim().toLowerCase();
      const value = rest.join(":").trim();
      if (!field) {
        continue;
      }
      if (field === "user-agent") {
        if (!current || !readingAgents) {
          groups.push((current = { agents: [], rules: [], delay: null }));
        }
        // "FloorfableCatalogBot/1.0" names us as well as "FloorfableCatalogBot" does.
        current.agents.push(value === "*" ? "*" : (/^[a-z_-]+/i.exec(value)?.[0] ?? "").toLowerCase());
        readingAgents = true;
        continue;
      }
      if (field === "allow" || field === "disallow") {
        readingAgents = false;
        // An empty Disallow means "everything is fine".
        if (value) {
          current?.rules.push({
            allow: field === "allow",
            path: value.startsWith("*") ? value : value.replace(/^\/?/, "/"),
          });
        }
      } else if (field === "crawl-delay") {
        readingAgents = false;
        const seconds = Number(value);
        if (current && value && Number.isFinite(seconds) && seconds >= 0) {
          current.delay = seconds * 1000;
        }
      }
    }

    // A group is ours if its name is the start of our name. The longest such name is the most specific.
    const us = product.toLowerCase();
    const longest = Math.max(
      0,
      ...groups.flatMap((g) => g.agents.filter((a) => a !== "*" && us.startsWith(a)).map((a) => a.length)),
    );
    const wanted = longest > 0 ? us.slice(0, longest) : "*";
    const chosen = groups.filter((g) => g.agents.includes(wanted));
    const delay = chosen.map((g) => g.delay).find((d) => d !== null) ?? 0;
    return new Robots(
      chosen.flatMap((g) => g.rules),
      Math.min(delay, MAX_CRAWL_DELAY_MS),
    );
  }
}
