import { createHash } from "node:crypto";

import sharp from "sharp";

import { transaction } from "./database.ts";
import type { Pool } from "./database.ts";
import { HttpError, RobotsError } from "./http.ts";
import type { HttpClient } from "./http.ts";
import type { Logger } from "./log.ts";
import { applyGate } from "./publish.ts";
import type { ImageStorage } from "./storage.ts";
import { message } from "./types.ts";

/**
 * Makes our own copies of product pictures. A picture is downloaded with a size limit, checked to really be one,
 * re-encoded, which also drops anything hidden in it, and stored under its fingerprint so repeats cost nothing.
 */

const MAX_BYTES = 20 * 1024 * 1024;
/** A small file can unpack into an enormous picture. This is about 8,000 pixels square. */
const MAX_PIXELS = 64_000_000;
const MIN_SIDE = 200;
const FULL_SIDE = 1600;
const THUMBNAIL_SIDE = 400;
const MAX_ATTEMPTS = 5;
/** Long enough to download and convert a picture. After that another worker may try. */
const CLAIM_MINUTES = 10;

/** Trying again won't help: the file isn't a picture we can use. */
export class BadImageError extends Error {}

const startsWith = (bytes: Buffer, signature: number[], at = 0) => signature.every((byte, i) => bytes[at + i] === byte);

/** What a file is, going by its first bytes. Names and headers can say anything. */
export function sniffImage(bytes: Buffer): "image/jpeg" | "image/png" | "image/webp" | "image/avif" | null {
  if (startsWith(bytes, [0xff, 0xd8, 0xff])) {
    return "image/jpeg";
  }
  if (startsWith(bytes, [0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a])) {
    return "image/png";
  }
  if (bytes.toString("latin1", 0, 4) === "RIFF" && bytes.toString("latin1", 8, 12) === "WEBP") {
    return "image/webp";
  }
  if (bytes.toString("latin1", 4, 8) === "ftyp" && /^avi[fs]/.test(bytes.toString("latin1", 8, 12))) {
    return "image/avif";
  }
  return null;
}

export type ConvertedImage = {
  sha256: string;
  full: Buffer;
  thumbnail: Buffer;
  widthPx: number;
  heightPx: number;
};

export async function convertImage(bytes: Buffer): Promise<ConvertedImage> {
  if (!sniffImage(bytes)) {
    throw new BadImageError("The file isn't a JPEG, PNG, WebP or AVIF picture");
  }
  try {
    const picture = sharp(bytes, { limitInputPixels: MAX_PIXELS, failOn: "error" });
    const { width, height } = await picture.metadata();
    if (Math.min(width, height) < MIN_SIDE) {
      throw new BadImageError(`The picture is only ${width} x ${height} pixels`);
    }
    const resized = (side: number) =>
      picture.clone().rotate().resize({ width: side, height: side, fit: "inside", withoutEnlargement: true });
    const full = await resized(FULL_SIDE).webp({ quality: 82 }).toBuffer({ resolveWithObject: true });
    const thumbnail = await resized(THUMBNAIL_SIDE).webp({ quality: 75 }).toBuffer();
    return {
      sha256: createHash("sha256").update(bytes).digest("hex"),
      full: full.data,
      thumbnail,
      widthPx: full.info.width,
      heightPx: full.info.height,
    };
  } catch (error) {
    if (error instanceof BadImageError) {
      throw error;
    }
    throw new BadImageError(`The picture couldn't be read: ${message(error)}`);
  }
}

export type ImageDeps = {
  pool: Pool;
  http: HttpClient;
  storage: ImageStorage;
  log: Logger;
  signal?: AbortSignal;
};

type Claimed = {
  id: string;
  product_id: string;
  source_url: string;
  attempts: number;
};

/** Takes some waiting pictures. Moving their next attempt into the future is what keeps other workers off them. */
async function claimImages(pool: Pool, limit: number): Promise<Claimed[]> {
  const { rows } = await pool.query<Claimed>(
    `UPDATE product_images SET attempts = attempts + 1, next_attempt_at = now() + $2 * interval '1 minute'
     WHERE id IN (
       SELECT i.id FROM product_images i JOIN products p ON p.id = i.product_id JOIN sources s ON s.id = p.source_id
       WHERE i.status = 'pending' AND i.active AND i.next_attempt_at <= now() AND p.state <> 'archived' AND p.category IS NOT NULL AND s.mirror_images
       ORDER BY i.position, i.next_attempt_at LIMIT $1 FOR UPDATE OF i SKIP LOCKED
     ) RETURNING id, product_id, source_url, attempts`,
    [limit, CLAIM_MINUTES],
  );
  return rows;
}

async function mirror(image: Claimed, { pool, http, storage }: ImageDeps) {
  const response = await http.download(image.source_url, {
    accept: "image/avif,image/webp,image/png,image/jpeg",
    maxBytes: MAX_BYTES,
  });
  if (response.status === 404 || response.status === 410) {
    throw new BadImageError(`The picture is gone (${response.status})`);
  }
  if (!response.ok) {
    throw new HttpError(`The picture's host answered ${response.status}`, response.status);
  }

  const { sha256, full, thumbnail, widthPx, heightPx } = await convertImage(response.bytes);
  const folder = `images/${sha256.slice(0, 2)}/${sha256}`;
  const key = `${folder}/full.webp`;
  const thumbnailKey = `${folder}/thumbnail.webp`;
  const known = await pool.query(
    "SELECT 1 FROM product_images WHERE sha256 = $1 AND status = 'stored' AND storage_key = $2 LIMIT 1",
    [sha256, key],
  );
  if (known.rowCount === 0) {
    await storage.put(key, full, "image/webp");
    await storage.put(thumbnailKey, thumbnail, "image/webp");
  }

  await transaction(pool, async (client) => {
    // Products are always locked before their pictures, so this can't deadlock with a run saving the same product.
    await client.query("SELECT 1 FROM products WHERE id = $1 FOR UPDATE", [image.product_id]);
    await client.query(
      `UPDATE product_images SET status = 'stored', storage_key = $2, thumbnail_key = $3, sha256 = $4, mime_type = 'image/webp', width_px = $5, height_px = $6, error = NULL WHERE id = $1`,
      [image.id, key, thumbnailKey, sha256, widthPx, heightPx],
    );
    await applyGate(client, [image.product_id]);
  });
}

/** Mirrors one batch of waiting pictures. Returns how many it took on, so the caller knows whether to come back at once. */
export async function mirrorPending(deps: ImageDeps, limit = 8): Promise<{ claimed: number; stored: number }> {
  const { pool, log, signal } = deps;
  const images = await claimImages(pool, limit);
  let stored = 0;
  await Promise.all(
    images.map(async (image) => {
      try {
        await mirror(image, deps);
        stored++;
      } catch (error) {
        if (signal?.aborted) {
          // We stopped, the picture didn't fail. Give it back.
          await pool.query(
            "UPDATE product_images SET attempts = attempts - 1, next_attempt_at = now() WHERE id = $1 AND status = 'pending'",
            [image.id],
          );
          return;
        }
        const final =
          error instanceof BadImageError ||
          (error instanceof RobotsError && error.forbidden) ||
          image.attempts >= MAX_ATTEMPTS;
        await pool.query(
          "UPDATE product_images SET status = $2, error = $3, next_attempt_at = now() + $4 * interval '1 minute' WHERE id = $1",
          [image.id, final ? "failed" : "pending", message(error).slice(0, 500), 5 * 4 ** image.attempts],
        );
        log.warn(`${image.product_id}: couldn't mirror ${image.source_url}: ${message(error)}`);
      }
    }),
  );
  return { claimed: images.length, stored };
}
