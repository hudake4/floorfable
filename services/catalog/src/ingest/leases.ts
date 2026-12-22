import { transaction } from "../database.ts";
import type { Client, Pool } from "../database.ts";
import { itemAt } from "../item-at.ts";
import { LeaseLostError } from "./lease-lost-error.ts";
import type { ClaimFilter, Lease, RunOutcome, Timing } from "./types.ts";

export async function claim(pool: Pool, owner: string, leaseMs: number, only?: ClaimFilter): Promise<Lease | null> {
  return transaction(pool, async (client) => {
    const { rows } = await client.query<{ id: string; lease_token: string }>(
      `UPDATE sources SET lease_owner = $1, lease_token = lease_token + 1, lease_expires_at = now() + $2 * interval '1 ms', refresh_requested_at = NULL
       WHERE id = (
         SELECT id FROM sources
         WHERE enabled AND (lease_expires_at IS NULL OR lease_expires_at < now())
           AND ($3::text IS NULL OR id = $3) AND ($4 OR next_run_at <= now() OR refresh_requested_at IS NOT NULL)
         ORDER BY refresh_requested_at NULLS LAST, next_run_at LIMIT 1 FOR UPDATE SKIP LOCKED
       ) RETURNING id, lease_token`,
      [owner, leaseMs, only?.sourceId ?? null, only?.evenIfNotDue ?? false],
    );
    const [claimed] = rows;
    return claimed
      ? { sourceId: claimed.id, owner, token: claimed.lease_token, runId: await startRun(client, claimed.id) }
      : null;
  });
}

export async function renew(pool: Pool, lease: Lease, leaseMs: number): Promise<boolean> {
  const { rowCount } = await pool.query(
    "UPDATE sources SET lease_expires_at = now() + $3 * interval '1 ms' WHERE id = $1 AND lease_token = $2 AND lease_owner IS NOT NULL AND lease_expires_at > now()",
    [lease.sourceId, lease.token, leaseMs],
  );
  return rowCount === 1;
}

export async function whileLeased<Result>(
  pool: Pool,
  lease: Lease,
  work: (client: Client) => Promise<Result>,
): Promise<Result> {
  return transaction(pool, async (client) => {
    const { rowCount } = await client.query(
      "SELECT 1 FROM sources WHERE id = $1 AND lease_token = $2 AND lease_owner IS NOT NULL AND lease_expires_at > now() FOR UPDATE",
      [lease.sourceId, lease.token],
    );
    if (rowCount !== 1) {
      throw new LeaseLostError(lease.sourceId);
    }
    return work(client);
  });
}

export async function finish(
  pool: Pool,
  lease: Lease,
  { status, error, counts }: RunOutcome,
  { refreshMs, retryMs }: Timing,
): Promise<void> {
  await whileLeased(pool, lease, async (client) => {
    await client.query(
      "UPDATE scrape_runs SET finished_at = now(), status = $2, error = $3, seen = $4, saved = $5, skipped = $6, archived = $7, sized = $8 WHERE id = $1",
      [lease.runId, status, error, counts.seen, counts.saved, counts.skipped, counts.archived, counts.sized],
    );
    await client.query(
      `UPDATE sources SET lease_owner = NULL, lease_expires_at = NULL,
         failure_streak = CASE WHEN $2 THEN 0 ELSE failure_streak + 1 END,
         next_run_at = now() + CASE WHEN $2 THEN $3 ELSE least($3, $4 * power(2, least(failure_streak, 10))) END * interval '1 ms'
       WHERE id = $1`,
      [lease.sourceId, status === "success", refreshMs, retryMs],
    );
  });
}

async function startRun(client: Client, sourceId: string): Promise<string> {
  await client.query(
    "UPDATE scrape_runs SET status = 'failed', finished_at = now(), error = 'The worker stopped before this run finished.' WHERE source_id = $1 AND status = 'running'",
    [sourceId],
  );
  const { rows } = await client.query<{ id: string }>("INSERT INTO scrape_runs (source_id) VALUES ($1) RETURNING id", [
    sourceId,
  ]);
  return itemAt(rows, 0).id;
}
