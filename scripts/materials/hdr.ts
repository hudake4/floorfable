import { itemAt } from "../../src/lib/item-at.ts";

const SHORTEST_RUN = 4;
const LONGEST_RUN = 127;
const LONGEST_COPY = 128;
const BYTES_PER_PIXEL = [0, 1, 2, 3];

export function encodeHdr(pixels: number[][], width: number): Buffer {
  const height = pixels.length / width;
  const header = Buffer.from(`#?RADIANCE\nFORMAT=32-bit_rle_rgbe\n\n-Y ${height} +X ${width}\n`);
  const rows = Array.from({ length: height }, (_, y) => encodeRow(pixels.slice(y * width, (y + 1) * width)));
  return Buffer.concat([header, ...rows]);
}

function encodeRow(pixels: number[][]): Buffer {
  const encoded = pixels.map((pixel) => shareExponent(pixel));
  const start = [2, 2, Math.floor(pixels.length / 256), pixels.length % 256];
  const packed = BYTES_PER_PIXEL.flatMap((byte) => pack(encoded.map((pixel) => itemAt(pixel, byte))));
  return Buffer.from([...start, ...packed]);
}

function shareExponent(colors: number[]): number[] {
  const brightest = Math.max(...colors);
  if (brightest < 1e-32) {
    return [0, 0, 0, 0];
  }
  const exponent = Math.ceil(Math.log2(brightest) + 1e-9);
  return [...colors.map((color) => Math.min(255, Math.floor((color / 2 ** exponent) * 256))), exponent + 128];
}

function pack(row: number[]): number[] {
  const packed: number[] = [];
  let index = 0;
  while (index < row.length) {
    const run = runLength(row, index);
    if (run >= SHORTEST_RUN) {
      packed.push(128 + run, itemAt(row, index));
      index += run;
    } else {
      const end = findCopyEnd(row, index);
      packed.push(end - index, ...row.slice(index, end));
      index = end;
    }
  }
  return packed;
}

function findCopyEnd(row: number[], start: number): number {
  let end = start;
  while (end < row.length && end - start < LONGEST_COPY && runLength(row, end) < SHORTEST_RUN) {
    end += 1;
  }
  return end;
}

function runLength(row: number[], start: number): number {
  let length = 1;
  while (start + length < row.length && length < LONGEST_RUN && row[start + length] === row[start]) {
    length += 1;
  }
  return length;
}
