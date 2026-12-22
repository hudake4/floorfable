import sharp from "sharp";
import type { Sharp } from "sharp";

import type { Pixel } from "../lib/plan/schema.ts";

type Size = { width: number; height: number };
type Crop = Size & { left: number; top: number };

export type PreparedImage = Size & {
  data: string;
  mediaType: "image/png" | "image/jpeg";
  full: Size;
  offset: Pixel;
};

const MAX_EDGE = 2576;
const MAX_TILES = 4784;
const TILE = 28;
const MAX_PNG_BYTES = 4_000_000;
const MAX_INPUT_PIXELS = 100_000_000;
const JPEG_QUALITY = 88;
const TRIM_THRESHOLD = 20;
const SMALLEST_CONTENT = 50;
const SUPPORTED_FORMATS = new Set(["jpeg", "png", "webp", "gif"]);

export class UnreadableImageError extends Error {
  override name = "UnreadableImageError";
}

export function fitForClaude(full: Size, maxTiles = MAX_TILES): Size {
  if (fitsLimits(full, maxTiles)) {
    return full;
  }
  let fittingEdge = 1;
  let oversizedEdge = Math.max(full.width, full.height);
  while (fittingEdge + 1 < oversizedEdge) {
    const edge = Math.floor((fittingEdge + oversizedEdge) / 2);
    if (fitsLimits(shrinkTo(full, edge), maxTiles)) {
      fittingEdge = edge;
    } else {
      oversizedEdge = edge;
    }
  }
  return shrinkTo(full, fittingEdge);
}

function fitsLimits({ width, height }: Size, maxTiles: number): boolean {
  const across = Math.ceil(width / TILE);
  const down = Math.ceil(height / TILE);
  return Math.max(across, down) * TILE <= MAX_EDGE && across * down <= maxTiles;
}

function shrinkTo({ width, height }: Size, longestEdge: number): Size {
  const ratio = longestEdge / Math.max(width, height);
  return { width: Math.max(1, Math.floor(width * ratio)), height: Math.max(1, Math.floor(height * ratio)) };
}

export async function prepareImage(bytes: Uint8Array, maxTiles?: number): Promise<PreparedImage> {
  try {
    const { whole, full } = await decodeUpright(bytes);
    const crop = await findContent(whole.clone(), full);
    const size = fitForClaude({ width: crop.width, height: crop.height }, maxTiles);
    const zoom = size.width / crop.width;
    const image = whole.clone().extract(crop).resize({ width: size.width, height: size.height, fit: "fill" });
    return {
      ...(await encode(image)),
      ...size,
      full: { width: Math.round(full.width * zoom), height: Math.round(full.height * zoom) },
      offset: { x: Math.round(crop.left * zoom), y: Math.round(crop.top * zoom) },
    };
  } catch (error) {
    throw new UnreadableImageError("That file couldn't be opened. Use a JPG, PNG, WebP or GIF picture.", {
      cause: error,
    });
  }
}

async function decodeUpright(bytes: Uint8Array): Promise<{ whole: Sharp; full: Size }> {
  const source = sharp(bytes, { limitInputPixels: MAX_INPUT_PIXELS });
  const { format } = await source.metadata();
  if (!SUPPORTED_FORMATS.has(format)) {
    throw new TypeError(`Pictures in the ${format} format aren't supported.`);
  }
  const { data, info } = await source
    .autoOrient()
    .flatten({ background: "#ffffff" })
    .removeAlpha()
    .raw()
    .toBuffer({ resolveWithObject: true });
  const { width, height, channels } = info;
  return { whole: sharp(data, { raw: { width, height, channels } }), full: { width, height } };
}

async function encode(image: Sharp): Promise<Pick<PreparedImage, "data" | "mediaType">> {
  const png = await image.clone().png().toBuffer();
  if (png.length <= MAX_PNG_BYTES) {
    return { data: png.toString("base64"), mediaType: "image/png" };
  }
  const jpeg = await image.clone().jpeg({ quality: JPEG_QUALITY }).toBuffer();
  return { data: jpeg.toString("base64"), mediaType: "image/jpeg" };
}

async function findContent(image: Sharp, full: Size): Promise<Crop> {
  const { info } = await image.trim({ threshold: TRIM_THRESHOLD }).toBuffer({ resolveWithObject: true });
  if (info.width < SMALLEST_CONTENT || info.height < SMALLEST_CONTENT) {
    return { left: 0, top: 0, ...full };
  }
  const margin = Math.round(Math.max(info.width, info.height) * 0.01) + 4;
  const contentLeft = -(info.trimOffsetLeft ?? 0);
  const contentTop = -(info.trimOffsetTop ?? 0);
  const left = Math.max(0, contentLeft - margin);
  const top = Math.max(0, contentTop - margin);
  return {
    left,
    top,
    width: Math.min(full.width, contentLeft + info.width + margin) - left,
    height: Math.min(full.height, contentTop + info.height + margin) - top,
  };
}
