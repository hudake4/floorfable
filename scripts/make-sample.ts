// Draws the sample apartment as a floor plan picture. Run: npm run make-sample
import { writeFile } from "node:fs/promises";
import { SAMPLE_IMAGE } from "../src/lib/sample.ts";
import { draw } from "./eval/draw.ts";
import { CASES } from "./eval/cases.ts";

await writeFile(`public${SAMPLE_IMAGE.src}`, await draw(CASES.apartment!));
console.log(`Wrote public${SAMPLE_IMAGE.src}`);
