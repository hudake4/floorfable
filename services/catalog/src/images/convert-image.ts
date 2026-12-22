import { createHash } from "node:crypto";

import sharp from "sharp";
import type { Sharp } from "sharp";

import { message } from "../message.ts";
import { BadImageError } from "./bad-image-error.ts";
import { sniffImage } from "./sniff-image.ts";

export type ConvertedImage = {
  sha256: string;
  full: Buffer;
  thumbnail: Buffer;
  widthPx: number;
  heightPx: number;
};

const MAX_PIXELS = 64_000_000;
const MIN_SIDE = 200;
const FULL_SIDE = 1600;
const THUMBNAIL_SIDE = 400;

export async function convertImage(bytes: Buffer): Promise<ConvertedImage> {
  if (sniffImage(bytes) === null) {
    throw new BadImageError("The file isn't a JPEG, PNG, WebP or AVIF picture");
  }
  try {
    return await convert(bytes);
  } catch (error) {
    throw error instanceof BadImageError ? error : new BadImageError(`The picture couldn't be read: ${message(error)}`);
  }
}

async function convert(bytes: Buffer): Promise<ConvertedImage> {
  const picture = sharp(bytes, { limitInputPixels: MAX_PIXELS, failOn: "error" });
  const { width, height } = await picture.metadata();
  if (Math.min(width, height) < MIN_SIDE) {
    throw new BadImageError(`The picture is only ${width} x ${height} pixels`);
  }
  const full = await resized(picture, FULL_SIDE).webp({ quality: 82 }).toBuffer({ resolveWithObject: true });
  return {
    sha256: createHash("sha256").update(bytes).digest("hex"),
    full: full.data,
    thumbnail: await resized(picture, THUMBNAIL_SIDE).webp({ quality: 75 }).toBuffer(),
    widthPx: full.info.width,
    heightPx: full.info.height,
  };
}

function resized(picture: Sharp, side: number): Sharp {
  return picture.clone().rotate().resize({ width: side, height: side, fit: "inside", withoutEnlargement: true });
}
