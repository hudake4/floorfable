import { parseArgs } from "node:util";

import type { Effort, Settings } from "../../src/server/claude.ts";
import { FIRST_LOOK } from "../../src/server/read-plan.ts";

export type EvalOptions = {
  settings: Settings[];
  caseNames: string[];
  trials: number;
  tiles: number | undefined;
  spendingLimit: number;
  onlyDraw: boolean;
};

const EFFORTS: Effort[] = ["low", "medium", "high"];

export function readOptions(knownCases: string[]): EvalOptions {
  const { values } = parseArgs({
    options: {
      models: { type: "string", default: FIRST_LOOK.model },
      efforts: { type: "string", default: FIRST_LOOK.effort },
      cases: { type: "string", default: knownCases.join(",") },
      trials: { type: "string", default: "1" },
      tiles: { type: "string" },
      "max-usd": { type: "string", default: "0.50" },
      draw: { type: "boolean", default: false },
    },
  });

  const caseNames = values.cases.split(",");
  const unknownCases = caseNames.filter((name) => !knownCases.includes(name));
  if (unknownCases.length > 0) {
    throw new Error(`No such case: ${unknownCases.join(", ")}`);
  }
  const spendingLimit = Number(values["max-usd"]);
  if (!(spendingLimit > 0)) {
    throw new RangeError("--max-usd must be above zero");
  }
  const efforts = values.efforts.split(",").map((effort) => parseEffort(effort));
  return {
    settings: values.models.split(",").flatMap((model) => efforts.map((effort) => ({ model, effort }))),
    caseNames,
    trials: Number(values.trials),
    tiles: values.tiles === undefined ? undefined : Number(values.tiles),
    spendingLimit,
    onlyDraw: values.draw,
  };
}

function parseEffort(text: string): Effort {
  const effort = EFFORTS.find((known) => known === text);
  if (!effort) {
    throw new RangeError(`--efforts must be some of: ${EFFORTS.join(", ")}`);
  }
  return effort;
}
