import { FloatType } from "three";
import { HDRLoader } from "three/addons/loaders/HDRLoader.js";

import { download, save } from "./files.ts";
import { encodeHdr } from "./hdr.ts";

type RoomPicture = { data: Float32Array; width: number; height: number };

const ROOM = "unfinished_office";
const SMALL_WIDTH = 256;
const VALUES_PER_PIXEL = 4;

export async function makeRoom(): Promise<void> {
  const file = await download(`HDRIs/hdr/1k/${ROOM}_1k.hdr`);
  const picture = readPicture(file);
  const [red, green, blue] = [0, 1, 2].map((channel) => shrinkToWhiteLight(picture, channel));
  if (!red || !green || !blue) {
    throw new Error("A picture needs three colours.");
  }
  const pixels = Array.from(red, (value, index) => [value, green[index] ?? 0, blue[index] ?? 0]);
  await save("room.hdr", encodeHdr(pixels, SMALL_WIDTH));
}

function readPicture(file: Buffer): RoomPicture {
  const { data, width, height } = new HDRLoader().setDataType(FloatType).parse(new Uint8Array(file).buffer);
  if (!(data instanceof Float32Array) || width === undefined || height === undefined) {
    throw new TypeError(`${ROOM} couldn't be read.`);
  }
  return { data, width, height };
}

function shrinkToWhiteLight({ data, width, height }: RoomPicture, channel: number): Float64Array {
  const step = width / SMALL_WIDTH;
  const light = new Float64Array((SMALL_WIDTH * height) / step);
  let total = 0;
  let area = 0;
  for (let y = 0; y < height; y++) {
    const cover = Math.sin(((y + 0.5) / height) * Math.PI);
    for (let x = 0; x < width; x++) {
      const value = data[(y * width + x) * VALUES_PER_PIXEL + channel] ?? 0;
      const target = Math.floor(y / step) * SMALL_WIDTH + Math.floor(x / step);
      light[target] = (light[target] ?? 0) + value / step ** 2;
      total += value * cover;
      area += cover;
    }
  }
  return light.map((value) => (value * area) / total);
}
