import { isForbiddenByRobots } from "../adapters/patience.ts";
import { transaction } from "../database.ts";
import type { Pool } from "../database.ts";
import { HttpError } from "../http-error.ts";
import type { HttpClient } from "../http-types.ts";
import type { Logger } from "../log.ts";
import { message } from "../message.ts";
import { applyGate } from "../publish/gate.ts";
import type { ImageStorage } from "../storage.ts";
import type { PublishedImage } from "../types.ts";
import { BadImageError } from "./bad-image-error.ts";
import { convertImage } from "./convert-image.ts";
import { claimImages, giveBack, noteFailure } from "./image-queue.ts";
import type { WaitingImage } from "./image-queue.ts";

export type ImageDeps = {
  pool: Pool;
  http: HttpClient;
  storage: ImageStorage;
  log: Logger;
  signal?: AbortSignal;
};

export type Mirrored = { claimed: number; stored: number };

const MAX_BYTES = 20 * 1024 * 1024;
const MAX_ATTEMPTS = 5;
const BATCH = 8;

export async function mirrorPending(deps: ImageDeps, limit = BATCH): Promise<Mirrored> {
  const images = await claimImages(deps.pool, limit);
  const results = await Promise.all(images.map(async (image) => tryToMirror(image, deps)));
  return { claimed: images.length, stored: results.filter(Boolean).length };
}

async function tryToMirror(image: WaitingImage, deps: ImageDeps): Promise<boolean> {
  try {
    await mirror(image, deps);
    return true;
  } catch (error) {
    await (deps.signal?.aborted === true ? giveBack(deps.pool, image) : recordFailure(image, error, deps));
    return false;
  }
}

async function recordFailure(image: WaitingImage, problem: unknown, { pool, log }: ImageDeps): Promise<void> {
  const isFinal = problem instanceof BadImageError || isForbiddenByRobots(problem) || image.attempts >= MAX_ATTEMPTS;
  await noteFailure(pool, image, message(problem), isFinal);
  log.warn(`${image.product_id}: couldn't mirror ${image.source_url}: ${message(problem)}`);
}

async function mirror(image: WaitingImage, { pool, http, storage }: ImageDeps): Promise<void> {
  const { sha256, full, thumbnail, widthPx, heightPx } = await convertImage(await download(http, image.source_url));
  const folder = `images/${sha256.slice(0, 2)}/${sha256}`;
  const stored = { key: `${folder}/full.webp`, thumbnailKey: `${folder}/thumbnail.webp`, widthPx, heightPx };
  if (!(await isStored(pool, sha256, stored.key))) {
    await storage.put(stored.key, full, "image/webp");
    await storage.put(stored.thumbnailKey, thumbnail, "image/webp");
  }
  await saveStored(pool, image, sha256, stored);
}

async function download(http: HttpClient, url: string): Promise<Buffer> {
  const { status, ok, bytes } = await http.download(url, {
    accept: "image/avif,image/webp,image/png,image/jpeg",
    maxBytes: MAX_BYTES,
  });
  if (status === 404 || status === 410) {
    throw new BadImageError(`The picture is gone (${status})`);
  }
  if (!ok) {
    throw new HttpError(`The picture's host answered ${status}`, status);
  }
  return bytes;
}

async function isStored(pool: Pool, sha256: string, key: string): Promise<boolean> {
  const { rowCount } = await pool.query(
    "SELECT 1 FROM product_images WHERE sha256 = $1 AND status = 'stored' AND storage_key = $2 LIMIT 1",
    [sha256, key],
  );
  return rowCount === 1;
}

async function saveStored(pool: Pool, image: WaitingImage, sha256: string, stored: PublishedImage): Promise<void> {
  await transaction(pool, async (client) => {
    await client.query("SELECT 1 FROM products WHERE id = $1 FOR UPDATE", [image.product_id]);
    await client.query(
      `UPDATE product_images SET status = 'stored', storage_key = $2, thumbnail_key = $3, sha256 = $4, mime_type = 'image/webp', width_px = $5, height_px = $6, error = NULL WHERE id = $1`,
      [image.id, stored.key, stored.thumbnailKey, sha256, stored.widthPx, stored.heightPx],
    );
    await applyGate(client, [image.product_id]);
  });
}
