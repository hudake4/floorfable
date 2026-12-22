import type { Client, Pool } from "../database.ts";
import { itemAt } from "../item-at.ts";
import { whileLeased } from "./leases.ts";
import type { ArchiveOutcome, Lease, Suspicion } from "./types.ts";

export const SHRINK_CONFIRMATIONS = 3;

export async function markListed(pool: Pool, lease: Lease, externalIds: readonly string[]): Promise<void> {
  if (externalIds.length > 0) {
    await whileLeased(pool, lease, async (client) =>
      client.query(
        "UPDATE products SET last_seen_run = $3, last_seen_at = now() WHERE source_id = $1 AND external_id = ANY($2)",
        [lease.sourceId, externalIds, lease.runId],
      ),
    );
  }
}

export async function archiveUnseen(pool: Pool, lease: Lease, { minimum, share }: Suspicion): Promise<ArchiveOutcome> {
  return whileLeased(pool, lease, async (client) => {
    const { listed, gone } = await countUnseen(client, lease);
    const isSuspicious = gone > 0 && (gone === listed || (listed >= minimum && gone > listed * share));
    if (await mustWait(client, lease, isSuspicious)) {
      return { held: gone, of: listed };
    }
    const { rowCount } = await client.query(
      "UPDATE products SET state = 'archived', staging_reasons = '{delisted}', updated_at = now() WHERE source_id = $1 AND state <> 'archived' AND last_seen_run <> $2",
      [lease.sourceId, lease.runId],
    );
    return { archived: rowCount ?? 0 };
  });
}

async function countUnseen(client: Client, lease: Lease): Promise<{ listed: number; gone: number }> {
  const { rows } = await client.query<{ listed: number; gone: number }>(
    `SELECT count(*)::int AS listed, (count(*) FILTER (WHERE last_seen_run <> $2))::int AS gone FROM products WHERE source_id = $1 AND state <> 'archived'`,
    [lease.sourceId, lease.runId],
  );
  return itemAt(rows, 0);
}

async function mustWait(client: Client, { sourceId }: Lease, isSuspicious: boolean): Promise<boolean> {
  const { rows } = await client.query<{ shrink_streak: number }>(
    `UPDATE sources SET shrink_streak = CASE WHEN $2 AND shrink_streak + 1 < $3 THEN shrink_streak + 1 ELSE 0 END WHERE id = $1 RETURNING shrink_streak`,
    [sourceId, isSuspicious, SHRINK_CONFIRMATIONS],
  );
  return itemAt(rows, 0).shrink_streak > 0;
}
