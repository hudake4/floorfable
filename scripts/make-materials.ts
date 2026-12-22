// Downloads the scans listed in src/lib/materials.ts from Poly Haven and shrinks them into
// public/materials. The results are committed, so this only needs running to change them.
//   node scripts/make-materials.ts
import { mkdir, writeFile } from "node:fs/promises";
import sharp from "sharp";
import * as THREE from "three";
import { HDRLoader } from "three/addons/loaders/HDRLoader.js";
import { SURFACES } from "../src/lib/materials.ts";

const FOLDER = new URL("../public/materials/", import.meta.url);
const SOURCE = "https://dl.polyhaven.org/file/ph-assets";
const ROOM = "unfinished_office";
const PIXELS = 1024;
const ROOM_WIDTH = 256;

/**
 * Where the joints between boards or tiles are in a scan, in pixels of its 2048. Pictures are
 * shifted so that every board and tile starts at the edge, which lets the app deal them out one by one.
 */
const JOINTS: Partial<Record<string, { top: number; left: number[] }>> = {
  oak: { top: 133, left: [121, 1860, 1542, 1193, 1845, 1538, 1233, 420] },
  tile: { top: 0, left: [196] },
};

async function download(path: string): Promise<Buffer> {
  const response = await fetch(`${SOURCE}/${path}`);
  if (!response.ok) throw new Error(`${path}: ${response.status}`);
  return Buffer.from(await response.arrayBuffer());
}

async function save(name: string, bytes: Uint8Array) {
  await writeFile(new URL(name, FOLDER), bytes);
  console.log(`${name}  ${(bytes.length / 1024).toFixed(0)} KB`);
}

/** The average colour, worked out on light rather than on sRGB numbers, as the graphics card does. */
async function averageColor(picture: Buffer): Promise<string> {
  const { data, info } = await sharp(picture).raw().toBuffer({ resolveWithObject: true });
  const sum = new THREE.Color(0, 0, 0);
  const pixel = new THREE.Color();
  for (let i = 0; i < data.length; i += info.channels) sum.add(pixel.setRGB(data[i]! / 255, data[i + 1]! / 255, data[i + 2]! / 255, THREE.SRGBColorSpace));
  return `#${sum.multiplyScalar(info.channels / data.length).getHexString()}`;
}

/** Weathered stone looks patchy as a clean indoor tile, so its light and dark marks are softened. */
const CONTRAST: Partial<Record<string, number>> = { tile: 0.55 };

/** Shifts a scan so that its boards or tiles start at the edge. */
async function lineUp(picture: Buffer, name: string): Promise<Buffer> {
  const plain = sharp(picture).toColourspace("srgb").removeAlpha();
  const joints = JOINTS[name];
  if (!joints) return plain.png().toBuffer();
  const { data, info } = await plain.raw().toBuffer({ resolveWithObject: true });
  const { width, height, channels } = info;
  const out = Buffer.alloc(data.length);
  const line = width * channels;
  for (let y = 0; y < height; y++) {
    const from = ((y + joints.top) % height) * line;
    const cut = joints.left[Math.floor((y / height) * joints.left.length)]! * channels;
    data.copy(out, y * line, from + cut, from + line);
    data.copy(out, (y + 1) * line - cut, from, from + cut);
  }
  return sharp(out, { raw: { width, height, channels } }).png().toBuffer();
}

async function makeSurface(name: string, scan: string) {
  const [color, bumps] = await Promise.all(["diff", "nor_gl"].map((map) => download(`Textures/png/2k/${scan}/${scan}_${map}_2k.png`)));
  const linedUp = await lineUp(color!, name);
  const contrast = CONTRAST[name] ?? 1;
  const { channels } = await sharp(linedUp).stats();
  const soft = sharp(linedUp).linear(channels.map(() => contrast), channels.map(({ mean }) => mean * (1 - contrast)));
  const small = await soft.resize(PIXELS, PIXELS).webp({ quality: 86, smartSubsample: true, effort: 6 }).toBuffer();
  await save(`${name}-color.webp`, small);
  await save(`${name}-normal.webp`, await sharp(await lineUp(bumps!, name)).resize(PIXELS, PIXELS).webp({ quality: 88, smartSubsample: true, effort: 6 }).toBuffer());
  console.log(`${name}  average ${await averageColor(small)}`);
}

/** Shrinks the room to a size that still suits soft light, and scales each colour so that the light is white, and as bright as 1, on average. */
async function makeRoom() {
  const file = await download(`HDRIs/hdr/1k/${ROOM}_1k.hdr`);
  const { data, width, height } = new HDRLoader().setDataType(THREE.FloatType).parse(new Uint8Array(file).buffer) as { data: Float32Array; width: number; height: number };
  const step = width / ROOM_WIDTH;
  const rows = height / step;
  const light = new Float64Array(ROOM_WIDTH * rows * 3);
  const total = [0, 0, 0];
  let area = 0;
  for (let y = 0; y < height; y++) {
    // Rows near the top and bottom of the picture cover less of the room.
    const cover = Math.sin(((y + 0.5) / height) * Math.PI);
    for (let x = 0; x < width; x++) {
      const to = (Math.floor(y / step) * ROOM_WIDTH + Math.floor(x / step)) * 3;
      for (let c = 0; c < 3; c++) {
        const value = data[(y * width + x) * 4 + c]!;
        light[to + c]! += value / step ** 2;
        total[c]! += value * cover;
      }
      area += cover;
    }
  }
  const bytes: number[] = [];
  for (let y = 0; y < rows; y++) {
    bytes.push(2, 2, ROOM_WIDTH >> 8, ROOM_WIDTH & 255);
    const row = Array.from({ length: ROOM_WIDTH }, (_, x) => toRgbe([0, 1, 2].map((c) => (light[(y * ROOM_WIDTH + x) * 3 + c]! * area) / total[c]!)));
    for (let c = 0; c < 4; c++) bytes.push(...packRow(row.map((pixel) => pixel[c]!)));
  }
  const header = `#?RADIANCE\nFORMAT=32-bit_rle_rgbe\n\n-Y ${rows} +X ${ROOM_WIDTH}\n`;
  await save("room.hdr", Buffer.concat([Buffer.from(header), Buffer.from(bytes)]));
}

/** Three colours sharing one exponent, which is how .hdr files hold very bright light. */
function toRgbe(rgb: number[]): number[] {
  const most = Math.max(...rgb);
  if (most < 1e-32) return [0, 0, 0, 0];
  const exponent = Math.ceil(Math.log2(most) + 1e-9);
  return [...rgb.map((v) => Math.min(255, Math.floor((v / 2 ** exponent) * 256))), exponent + 128];
}

/** The .hdr format's own packing: a run of equal bytes becomes a count and one byte. */
function packRow(row: number[]): number[] {
  const out: number[] = [];
  const runAt = (i: number) => {
    let n = 1;
    while (i + n < row.length && n < 127 && row[i + n] === row[i]) n++;
    return n;
  };
  for (let i = 0; i < row.length; ) {
    const run = runAt(i);
    if (run >= 4) {
      out.push(128 + run, row[i]!);
      i += run;
      continue;
    }
    const from = i;
    while (i < row.length && i - from < 128 && runAt(i) < 4) i++;
    out.push(i - from, ...row.slice(from, i));
  }
  return out;
}

await mkdir(FOLDER, { recursive: true });
await Promise.all([...Object.entries(SURFACES).map(([name, { scan }]) => makeSurface(name, scan)), makeRoom()]);
