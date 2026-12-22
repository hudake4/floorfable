import { mkdir, writeFile } from "node:fs/promises";

import type { Settings } from "../../src/server/claude.ts";
import { prepareImage } from "../../src/server/image.ts";
import { readPlan } from "../../src/server/read-plan.ts";
import { CASES } from "./cases.ts";
import { draw } from "./draw.ts";
import type { Drawing } from "./draw.ts";
import { readOptions } from "./options.ts";
import { printReport } from "./report.ts";
import type { Result } from "./report.ts";
import { score } from "./score.ts";

type TestPicture = { name: string; drawing: Drawing; bytes: Buffer };
type Job = { settings: Settings; picture: TestPicture; trial: number };

const OUTPUT_FOLDER = ".cache/eval";
const READINGS_AT_ONCE = 5;

const options = readOptions([...CASES.keys()]);
const pictures = await drawPictures();
if (options.onlyDraw) {
  console.info(`Saved ${pictures.length} pictures in ${OUTPUT_FOLDER}`);
} else {
  await evaluate();
}

async function drawPictures(): Promise<TestPicture[]> {
  await mkdir(OUTPUT_FOLDER, { recursive: true });
  const chosen = [...CASES].filter(([name]) => options.caseNames.includes(name));
  return Promise.all(
    chosen.map(async ([name, drawing]) => {
      const bytes = await draw(drawing);
      await writeFile(`${OUTPUT_FOLDER}/${name}.${drawing.worn === true ? "jpg" : "png"}`, bytes);
      return { name, drawing, bytes };
    }),
  );
}

async function evaluate(): Promise<void> {
  const jobs = options.settings.flatMap((settings) =>
    pictures.flatMap((picture) =>
      Array.from({ length: options.trials }, (_, index) => ({ settings, picture, trial: index + 1 })),
    ),
  );
  const results: Result[] = [];
  let spent = 0;

  async function workThroughJobs(): Promise<void> {
    const job = spent < options.spendingLimit ? jobs.shift() : undefined;
    if (!job) {
      return;
    }
    const result = await evaluateOne(job);
    spent += result.dollars;
    results.push(result);
    await workThroughJobs();
  }

  await Promise.all(Array.from({ length: READINGS_AT_ONCE }, async () => workThroughJobs()));
  printReport(results, options.caseNames);
  const skipped = jobs.length > 0 ? `. Skipped ${jobs.length} readings at the $${options.spendingLimit} limit.` : "";
  console.info(`\nSpent about $${spent.toFixed(3)}${skipped}`);
}

async function evaluateOne({ settings, picture, trial }: Job): Promise<Result> {
  const setup = `${settings.model.replace("claude-", "")} ${settings.effort}`;
  const started = Date.now();
  const about = { setup, caseName: picture.name };
  let dollars = 0;
  try {
    const image = await prepareImage(picture.bytes, options.tiles);
    const reading = await readPlan(image, undefined, settings);
    ({ dollars } = reading);
    const seconds = (Date.now() - started) / 1000;
    const fileName = `${setup.replace(" ", "-")}-${picture.name}-${trial}.json`;
    await writeFile(`${OUTPUT_FOLDER}/${fileName}`, JSON.stringify(reading.plan));
    return {
      ...about,
      scores: score(picture.drawing.plan, reading.plan, picture.drawing.units !== null),
      dollars,
      seconds,
      tokens: { input: reading.inputTokens, cached: reading.cachedTokens, output: reading.outputTokens },
      problem: null,
    };
  } catch (error) {
    return {
      ...about,
      scores: null,
      dollars,
      seconds: (Date.now() - started) / 1000,
      tokens: { input: 0, cached: 0, output: 0 },
      problem: error instanceof Error ? error.message : String(error),
    };
  }
}
