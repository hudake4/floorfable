import { writeFile } from "node:fs/promises";

import { SAMPLE_IMAGE } from "../src/lib/sample.ts";
import { SAMPLE_DRAWING } from "./eval/cases.ts";
import { draw } from "./eval/draw.ts";

const picture = await draw(SAMPLE_DRAWING);
await writeFile(`public${SAMPLE_IMAGE.src}`, picture);
console.info(`Wrote public${SAMPLE_IMAGE.src}`);
