import { writeFile } from "node:fs/promises";

import { FURNITURE_TYPES } from "../src/lib/plan/furniture/catalog.ts";
import { buildPiece } from "./furniture/build-piece.ts";
import { writeGltf } from "./furniture/gltf.ts";

const FILE = "public/furniture/models.json";
const [folder] = process.argv.slice(2);

if (folder === undefined) {
  throw new Error("Pass the Models folder of Kenney's Furniture Kit. See public/furniture/SOURCES.md.");
}
const pieces = await Promise.all(FURNITURE_TYPES.map(async (type) => buildPiece(folder, type)));
await writeFile(FILE, `${writeGltf(pieces)}\n`);
console.info(`Wrote ${FILE}. Run npm run lint:fix to format it.`);
