export const TITLE_TYPES = [
  "feat",
  "fix",
  "perf",
  "refactor",
  "docs",
  "test",
  "build",
  "ci",
  "chore",
  "style",
  "revert",
] as const;

const TITLE = new RegExp(String.raw`^(?:${TITLE_TYPES.join("|")})(?:\([\w./-]+\))?!?: \S`, "u");

export function isConventionalTitle(title: string): boolean {
  return TITLE.test(title);
}
