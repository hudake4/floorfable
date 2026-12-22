import sharp from "sharp";
import type { Sharp } from "sharp";

import { itemAt } from "../../src/lib/item-at.ts";
import { SURFACES } from "../../src/lib/materials.ts";
import type { SurfaceName } from "../../src/lib/materials.ts";
import { averageColor } from "./average-color.ts";
import { download, save } from "./files.ts";

type Joints = { top: number; left: number[] };

const PIXELS = 1024;
const JOINTS = new Map<SurfaceName, Joints>([
  ["oak", { top: 133, left: [121, 1860, 1542, 1193, 1845, 1538, 1233, 420] }],
  ["tile", { top: 0, left: [196] }],
]);
const SOFTER_CONTRAST = new Map<SurfaceName, number>([["tile", 0.55]]);

export async function makeSurface(name: SurfaceName): Promise<void> {
  const [color, bumps] = await Promise.all([downloadMap(name, "diff"), downloadMap(name, "nor_gl")]);
  const softened = await soften(await lineUp(color, name), SOFTER_CONTRAST.get(name) ?? 1);
  const smallColor = await shrink(softened, 86);
  await save(`${name}-color.webp`, smallColor);
  await save(`${name}-normal.webp`, await shrink(sharp(await lineUp(bumps, name)), 88));
  const average = await averageColor(smallColor);
  console.info(`${name}  average #${average.getHexString()}`);
}

async function downloadMap(name: SurfaceName, map: string): Promise<Buffer> {
  const { scan } = SURFACES[name];
  return download(`Textures/png/2k/${scan}/${scan}_${map}_2k.png`);
}

async function shrink(picture: Sharp, quality: number): Promise<Buffer> {
  return picture.resize(PIXELS, PIXELS).webp({ quality, smartSubsample: true, effort: 6 }).toBuffer();
}

async function soften(picture: Buffer, contrast: number): Promise<Sharp> {
  const { channels } = await sharp(picture).stats();
  return sharp(picture).linear(
    channels.map(() => contrast),
    channels.map(({ mean }) => mean * (1 - contrast)),
  );
}

async function lineUp(picture: Buffer, name: SurfaceName): Promise<Buffer> {
  const plain = sharp(picture).toColourspace("srgb").removeAlpha();
  const joints = JOINTS.get(name);
  return joints ? startAtJoints(plain, joints) : plain.png().toBuffer();
}

async function startAtJoints(picture: Sharp, { top, left }: Joints): Promise<Buffer> {
  const { data, info } = await picture.raw().toBuffer({ resolveWithObject: true });
  const { width, height, channels } = info;
  const shifted = Buffer.alloc(data.length);
  const line = width * channels;
  for (let y = 0; y < height; y++) {
    const from = ((y + top) % height) * line;
    const cut = itemAt(left, Math.floor((y / height) * left.length)) * channels;
    data.copy(shifted, y * line, from + cut, from + line);
    data.copy(shifted, (y + 1) * line - cut, from, from + cut);
  }
  return sharp(shifted, { raw: { width, height, channels } }).png().toBuffer();
}
