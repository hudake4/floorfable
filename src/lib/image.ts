import sharp, { type Sharp } from "sharp";
import type { Pixel } from "./plan/schema.ts";

// Limits for Claude 4.7 and later models. Claude shrinks anything larger, which
// would shift every pixel position it reports, so we resize first.
// https://platform.claude.com/docs/en/build-with-claude/vision-coordinates
const MAX_EDGE = 2576;
const MAX_TILES = 4784;
const TILE = 28;
const MAX_PNG_BYTES = 4_000_000;

export class UnreadableImageError extends Error {}

type Size = { width: number; height: number };

/** The largest size, up to the original, that fits. Each 28 x 28 tile costs one token. */
export function fitForClaude(width: number, height: number, maxTiles = MAX_TILES): Size {
  const fits = (w: number, h: number) =>
    Math.ceil(w / TILE) * TILE <= MAX_EDGE &&
    Math.ceil(h / TILE) * TILE <= MAX_EDGE &&
    Math.ceil(w / TILE) * Math.ceil(h / TILE) <= maxTiles;
  if (fits(width, height)) return { width, height };
  const shrink = (long: number) => {
    const ratio = long / Math.max(width, height);
    return { width: Math.max(1, Math.floor(width * ratio)), height: Math.max(1, Math.floor(height * ratio)) };
  };
  let low = 1;
  let high = Math.max(width, height);
  while (low + 1 < high) {
    const mid = Math.floor((low + high) / 2);
    const size = shrink(mid);
    if (fits(size.width, size.height)) low = mid;
    else high = mid;
  }
  return shrink(low);
}

export type PreparedImage = Size & {
  data: string;
  mediaType: "image/png" | "image/jpeg";
  /** The whole picture at the same zoom, and where the part sent to Claude sits in it. */
  full: Size;
  offset: Pixel;
};

export async function prepareImage(bytes: Uint8Array, maxTiles?: number): Promise<PreparedImage> {
  try {
    const source = sharp(bytes, { limitInputPixels: 100_000_000 });
    const { format } = await source.metadata();
    if (!["jpeg", "png", "webp", "gif"].includes(format ?? "")) throw new Error(`unsupported format ${format}`);

    const upright = await source.autoOrient().flatten({ background: "#ffffff" }).removeAlpha().raw().toBuffer({ resolveWithObject: true });
    const { width, height, channels } = upright.info;
    const whole = () => sharp(upright.data, { raw: { width, height, channels } });

    // Blank borders cost tokens and leave fewer pixels for the plan itself.
    const crop = await findContent(whole(), width, height);
    const size = fitForClaude(crop.width, crop.height, maxTiles);
    const zoom = size.width / crop.width;
    const image = whole().extract(crop).resize({ ...size, fit: "fill" });
    const placed = {
      ...size,
      full: { width: Math.round(width * zoom), height: Math.round(height * zoom) },
      offset: { x: Math.round(crop.left * zoom), y: Math.round(crop.top * zoom) },
    };

    const png = await image.clone().png().toBuffer();
    if (png.length <= MAX_PNG_BYTES) return { data: png.toString("base64"), mediaType: "image/png", ...placed };
    const jpeg = await image.clone().jpeg({ quality: 88 }).toBuffer();
    return { data: jpeg.toString("base64"), mediaType: "image/jpeg", ...placed };
  } catch (cause) {
    throw new UnreadableImageError("That file couldn't be opened. Use a JPG, PNG, WebP or GIF picture.", { cause });
  }
}

async function findContent(image: Sharp, width: number, height: number) {
  const everything = { left: 0, top: 0, width, height };
  const { info } = await image.trim({ threshold: 20 }).toBuffer({ resolveWithObject: true });
  // An all-blank picture comes back untrimmed or tiny; send it as it is.
  if (info.width < 50 || info.height < 50) return everything;
  const margin = Math.round(Math.max(info.width, info.height) * 0.01) + 4;
  const left = Math.max(0, -(info.trimOffsetLeft ?? 0) - margin);
  const top = Math.max(0, -(info.trimOffsetTop ?? 0) - margin);
  return {
    left,
    top,
    width: Math.min(width, -(info.trimOffsetLeft ?? 0) + info.width + margin) - left,
    height: Math.min(height, -(info.trimOffsetTop ?? 0) + info.height + margin) - top,
  };
}
