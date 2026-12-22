import { execFileSync } from "node:child_process";
import { readFile } from "node:fs/promises";
import path from "node:path";

import { parse, Visitor } from "oxc-parser";
import type { Program } from "oxc-parser";

type FindComments = (file: string, source: string) => Promise<number[]> | number[];

const SCRIPT_EXTENSIONS = [".ts", ".tsx", ".mts", ".cts", ".js", ".jsx", ".mjs", ".cjs"];
const CSS_COMMENT = /"(?:\\.|[^"\\])*"|'(?:\\.|[^'\\])*'|(?<comment>\/\*)(?:[\s\S]*?\*\/|[\s\S]*)/gu;
const JSON_COMMENT = /"(?:\\.|[^"\\])*"|(?<comment>\/[/*])/gu;
const SVG_COMMENT = /(?<comment><!--|\/\*|(?<=<script(?:(?!<\/script)[\s\S])*)\/\/)/giu;
const YAML_COMMENT =
  /(?<=^[ \t]*(?:- +)*|: +|[[{,] *)(?:"(?:\\.|[^"\\\n])*"|'[^'\n]*')(?=\s*(?:$|[\]},:]|#))|(?<=^|[\s;])(?<comment>#)/gmu;
const DOCKERFILE_COMMENT = /"(?:\\.|[^"\\\n])*"|'[^'\n]*'|(?<=^|[\s;])(?<comment>#)/gmu;
const EMBEDDED_COMMENT = /(?<=[\s;,(){`]|(?<!\$\{[^{}]*)\})\/[/*]/gu;
const NODE_SHEBANG = "/usr/bin/env node";
const UNCHECKED_NAMES = new Set([".gitignore", ".env.example", ".dockerignore"]);
const UNCHECKED_EXTENSIONS = new Set([
  ".md",
  ".png",
  ".jpg",
  ".jpeg",
  ".webp",
  ".gif",
  ".ico",
  ".pdf",
  ".hdr",
  ".woff2",
]);

const FINDERS = new Map<string, FindComments>([
  ...SCRIPT_EXTENSIONS.map((extension) => [extension, findInScript] as const),
  [".css", matchComments(CSS_COMMENT)],
  [".json", matchComments(JSON_COMMENT)],
  [".svg", matchComments(SVG_COMMENT)],
  [".yml", matchComments(YAML_COMMENT)],
  [".yaml", matchComments(YAML_COMMENT)],
  [".dockerfile", matchComments(DOCKERFILE_COMMENT)],
]);

const present = listFiles("--cached", "--others", "--exclude-standard", "--deduplicate");
const deleted = new Set(listFiles("--deleted"));
const reports = await Promise.all(present.filter((file) => !deleted.has(file)).map(async (file) => checkFile(file)));
const problems = reports.flat();

for (const problem of problems) {
  console.error(problem);
}
if (problems.length > 0) {
  process.exitCode = 1;
} else {
  console.info("No comments found.");
}

function listFiles(...flags: string[]): string[] {
  const output = execFileSync("git", ["ls-files", "-z", ...flags], { encoding: "utf8" });
  return output.split("\0").filter((file) => file !== "");
}

async function checkFile(file: string): Promise<string[]> {
  const extension = findExtension(file);
  if (UNCHECKED_NAMES.has(path.basename(file)) || UNCHECKED_EXTENSIONS.has(extension)) {
    return [];
  }
  const findComments = FINDERS.get(extension);
  if (!findComments) {
    return [`${file} can't be checked for comments. Use a file type that scripts/check-comments.ts knows.`];
  }
  const source = await readFile(file, "utf8");
  const starts = await findComments(file, source);
  return starts.map((start) => {
    const linesBefore = source.slice(0, start).split("\n");
    const column = (linesBefore.at(-1)?.length ?? 0) + 1;
    const place = `${file}:${linesBefore.length}:${column}`;
    return `${place} Comments are banned. Delete it and say the same through names and structure.`;
  });
}

function findExtension(file: string): string {
  return path.basename(file) === "Dockerfile" ? ".dockerfile" : path.extname(file).toLowerCase();
}

async function findInScript(file: string, source: string): Promise<number[]> {
  const { comments, errors, program } = await parse(file, source);
  if (errors.length > 0) {
    throw new Error(`${file} couldn't be parsed: ${errors.map(({ message }) => message).join(", ")}`);
  }
  const { hashbang } = program;
  const isDisguisedComment = hashbang !== null && hashbang.value !== NODE_SHEBANG;
  const starts = [...comments.map(({ start }) => start), ...findInTemplates(program, source)];
  return [...new Set(isDisguisedComment ? [hashbang.start, ...starts] : starts)];
}

function matchComments(pattern: RegExp): FindComments {
  return (_, source) =>
    [...source.matchAll(pattern)].filter(({ groups }) => groups?.["comment"] !== undefined).map(({ index }) => index);
}

function findInTemplates(program: Program, source: string): number[] {
  const starts: number[] = [];
  const visitor = new Visitor({
    TemplateLiteral({ start, end }) {
      const matches = source.slice(start, end).matchAll(EMBEDDED_COMMENT);
      starts.push(...[...matches].map(({ index }) => start + index));
    },
  });
  visitor.visit(program);
  return starts;
}
