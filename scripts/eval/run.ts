// Has Claude read plans whose true measurements are known, then reports accuracy and price.
// This spends real money, so it stops starting new readings once --max-usd is reached.
//
//   npm run eval
//   npm run eval -- --models claude-opus-5-6,claude-sonnet-5-6 --efforts low,medium --trials 2
//   npm run eval -- --cases photo,office --tiles 2400
//   npm run eval -- --draw       saves the test pictures without calling Claude
import { mkdir, writeFile } from "node:fs/promises";
import { parseArgs } from "node:util";
import type { Effort } from "../../src/lib/claude.ts";
import { prepareImage } from "../../src/lib/image.ts";
import { FIRST_LOOK, readPlan } from "../../src/lib/read-plan.ts";
import { CASES } from "./cases.ts";
import { draw } from "./draw.ts";
import { overall, score, type Scores } from "./score.ts";

const { values: flags } = parseArgs({
  options: {
    models: { type: "string", default: FIRST_LOOK.model },
    efforts: { type: "string", default: FIRST_LOOK.effort },
    cases: { type: "string", default: Object.keys(CASES).join(",") },
    trials: { type: "string", default: "1" },
    tiles: { type: "string" },
    "max-usd": { type: "string", default: "0.50" },
    draw: { type: "boolean", default: false },
  },
});
const OUT = ".cache/eval";
const AT_ONCE = 5;
const limit = Number(flags["max-usd"]);
const names = flags.cases.split(",");
const unknown = names.filter((n) => !CASES[n]);
if (unknown.length || !(limit > 0)) throw new Error(unknown.length ? `No such case: ${unknown.join(", ")}` : "--max-usd must be above zero");

await mkdir(OUT, { recursive: true });
const pictures = new Map(await Promise.all(names.map(async (n) => [n, await draw(CASES[n]!)] as const)));
for (const [name, bytes] of pictures) await writeFile(`${OUT}/${name}.${CASES[name]!.worn ? "jpg" : "png"}`, bytes);
if (flags.draw) {
  console.log(`Saved ${pictures.size} pictures in ${OUT}`);
  process.exit();
}

type Result = { setup: string; name: string; scores: Scores | null; dollars: number; seconds: number; tokens: [number, number, number]; error?: string };
const results: Result[] = [];
let spent = 0;
let skipped = 0;

const jobs = flags.models.split(",").flatMap((model) =>
  flags.efforts.split(",").flatMap((effort) =>
    names.flatMap((name) => Array.from({ length: Number(flags.trials) }, () => ({ model, effort: effort as Effort, name }))),
  ),
);

async function work() {
  for (let job = jobs.shift(); job; job = jobs.shift()) {
    if (spent >= limit) {
      skipped++;
      continue;
    }
    const { model, effort, name } = job;
    const setup = `${model.replace("claude-", "")} ${effort}`;
    const started = Date.now();
    const seconds = () => (Date.now() - started) / 1000;
    try {
      const image = await prepareImage(pictures.get(name)!, flags.tiles ? Number(flags.tiles) : undefined);
      const reading = await readPlan(image, undefined, { model, effort });
      spent += reading.dollars;
      const scores = score(CASES[name]!.plan, reading.plan, CASES[name]!.units !== null);
      results.push({ setup, name, scores, dollars: reading.dollars, seconds: seconds(), tokens: [reading.inputTokens, reading.cachedTokens, reading.outputTokens] });
      await writeFile(`${OUT}/${setup.replace(" ", "-")}-${name}-${results.length}.json`, JSON.stringify(reading.plan));
    } catch (error) {
      results.push({ setup, name, scores: null, dollars: 0, seconds: seconds(), tokens: [0, 0, 0], error: (error as Error).message });
    }
  }
}
await Promise.all(Array.from({ length: AT_ONCE }, work));

const average = (list: number[]) => list.reduce((a, b) => a + b, 0) / list.length;
const percent = (n: number) => `${Math.round(n * 100)}%`;
const row = (cells: string[]) => console.log(cells.map((c, i) => (i < 2 ? c.padEnd(i ? 11 : 20) : c.padStart(10))).join(""));

row(["setup", "plan", "overall", "size", "walls", "openings", "rooms", "price", "seconds", "tokens in", "discount", "out"]);
for (const setup of [...new Set(results.map((r) => r.setup))]) {
  const mine = results.filter((r) => r.setup === setup);
  for (const name of [...names, "ALL"]) {
    const group = mine.filter((r) => name === "ALL" || r.name === name);
    if (!group.length) continue;
    const get = (key: keyof Scores) => percent(average(group.map((r) => r.scores?.[key] ?? 0)));
    row([
      setup, name, percent(average(group.map((r) => (r.scores ? overall(r.scores) : 0)))), get("size"), get("walls"), get("openings"), get("rooms"),
      `$${average(group.map((r) => r.dollars)).toFixed(4)}`, average(group.map((r) => r.seconds)).toFixed(0),
      ...[0, 1, 2].map((i) => Math.round(average(group.map((r) => r.tokens[i]!))).toString()),
    ]);
  }
}
for (const r of results) if (r.error) console.log(`FAILED ${r.setup} ${r.name}: ${r.error}`);
console.log(`\nSpent about $${spent.toFixed(3)}${skipped ? `. Skipped ${skipped} readings at the $${limit} limit.` : ""}`);
