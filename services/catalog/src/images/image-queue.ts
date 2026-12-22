import type { Pool } from "../database.ts";

export type WaitingImage = { id: string; product_id: string; source_url: string; attempts: number };

const CLAIM_MINUTES = 10;
const MAX_ERROR_CHARS = 500;
const FIRST_RETRY_MINUTES = 5;

export async function claimImages(pool: Pool, limit: number): Promise<WaitingImage[]> {
  const { rows } = await pool.query<WaitingImage>(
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

export async function giveBack(pool: Pool, { id }: WaitingImage): Promise<void> {
  await pool.query(
    "UPDATE product_images SET attempts = attempts - 1, next_attempt_at = now() WHERE id = $1 AND status = 'pending'",
    [id],
  );
}

export async function noteFailure(
  pool: Pool,
  { id, attempts }: WaitingImage,
  problem: string,
  isFinal: boolean,
): Promise<void> {
  await pool.query(
    "UPDATE product_images SET status = $2, error = $3, next_attempt_at = now() + $4 * interval '1 minute' WHERE id = $1",
    [id, isFinal ? "failed" : "pending", problem.slice(0, MAX_ERROR_CHARS), FIRST_RETRY_MINUTES * 4 ** attempts],
  );
}
