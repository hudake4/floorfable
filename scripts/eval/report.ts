import { overall } from "./score.ts";
import type { Scores } from "./score.ts";

export type Result = {
  setup: string;
  caseName: string;
  scores: Scores | null;
  dollars: number;
  seconds: number;
  tokens: { input: number; cached: number; output: number };
  problem: string | null;
};

const HEADINGS = [
  "setup",
  "plan",
  "overall",
  "size",
  "walls",
  "openings",
  "rooms",
  "price",
  "seconds",
  "tokens in",
  "discount",
  "out",
];
const LEFT_ALIGNED_WIDTHS = [20, 11];
const COLUMN_WIDTH = 10;
const EVERY_CASE = "ALL";

export function printReport(results: Result[], caseNames: string[]): void {
  printRow(HEADINGS);
  for (const setup of new Set(results.map((result) => result.setup))) {
    const ofSetup = results.filter((result) => result.setup === setup);
    for (const caseName of [...caseNames, EVERY_CASE]) {
      const group = ofSetup.filter((result) => caseName === EVERY_CASE || result.caseName === caseName);
      if (group.length > 0) {
        printRow([setup, caseName, ...summarize(group)]);
      }
    }
  }
  for (const { setup, caseName, problem } of results) {
    if (problem !== null) {
      console.info(`FAILED ${setup} ${caseName}: ${problem}`);
    }
  }
}

function summarize(group: Result[]): string[] {
  const averageOf = (read: (result: Result) => number): number => average(group.map((result) => read(result)));
  const averageScore = (key: keyof Scores): string => toPercent(averageOf(({ scores }) => scores?.[key] ?? 0));
  return [
    toPercent(averageOf(({ scores }) => (scores ? overall(scores) : 0))),
    averageScore("size"),
    averageScore("walls"),
    averageScore("openings"),
    averageScore("rooms"),
    `$${averageOf(({ dollars }) => dollars).toFixed(4)}`,
    averageOf(({ seconds }) => seconds).toFixed(0),
    averageOf(({ tokens }) => tokens.input).toFixed(0),
    averageOf(({ tokens }) => tokens.cached).toFixed(0),
    averageOf(({ tokens }) => tokens.output).toFixed(0),
  ];
}

function printRow(cells: string[]): void {
  const padded = cells.map((cell, index) => {
    const leftAlignedWidth = LEFT_ALIGNED_WIDTHS[index];
    return leftAlignedWidth === undefined ? cell.padStart(COLUMN_WIDTH) : cell.padEnd(leftAlignedWidth);
  });
  console.info(padded.join(""));
}

function average(values: number[]): number {
  return values.reduce((sum, value) => sum + value, 0) / values.length;
}

function toPercent(share: number): string {
  return `${Math.round(share * 100)}%`;
}
