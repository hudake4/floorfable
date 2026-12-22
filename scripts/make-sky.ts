import { mkdir, readFile, writeFile } from "node:fs/promises";

import {
  findChecksum,
  SKY_CHANNELS,
  SKY_COLUMNS,
  SKY_DATA_URL,
  SKY_NUMBER_BYTES,
  SKY_ROWS,
} from "../src/lib/sky-data.ts";

const ASSETS = new URL("../node_modules/@takram/three-atmosphere/assets/", import.meta.url);
const TARGET = new URL(`../public${SKY_DATA_URL}`, import.meta.url);
const ROW_BYTES = SKY_COLUMNS * SKY_CHANNELS * SKY_NUMBER_BYTES;

const [scattering, transmittance] = await Promise.all([
  readFile(new URL("scattering.bin", ASSETS)),
  readFile(new URL("transmittance.bin", ASSETS)),
]);
const viewsUpFromSeaLevel = scattering.subarray(SKY_ROWS * ROW_BYTES, SKY_ROWS * 2 * ROW_BYTES);
const sunlightAtSeaLevel = transmittance.subarray(0, ROW_BYTES);
const sky = {
  scattering: viewsUpFromSeaLevel.toString("base64"),
  sunlight: sunlightAtSeaLevel.toString("base64"),
};
const file = `${JSON.stringify(sky, null, 2)}\n`;

await mkdir(new URL(".", TARGET), { recursive: true });
await writeFile(TARGET, file);
console.info(`public${SKY_DATA_URL}  ${(file.length / 1024).toFixed(0)} KB`);
console.info(
  `checksums: scattering ${findChecksum(viewsUpFromSeaLevel)}, sunlight ${findChecksum(sunlightAtSeaLevel)}`,
);
