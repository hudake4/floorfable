import { transaction } from "../database.ts";
import type { Client, Pool } from "../database.ts";
import { inTurn } from "../in-turn.ts";
import type { Source } from "../sources.ts";

export async function syncSources(pool: Pool, sources: readonly Source[], mirrorUnconfirmed: boolean): Promise<void> {
  await transaction(pool, async (client) => {
    await inTurn(sources, async (source) => saveSource(client, source, mirrorUnconfirmed));
    await client.query("UPDATE sources SET enabled = false WHERE NOT id = ANY($1)", [sources.map(({ id }) => id)]);
    await client.query(
      `UPDATE products SET state = 'archived', staging_reasons = '{source-removed}', updated_at = now()
       WHERE state <> 'archived' AND source_id IN (SELECT id FROM sources WHERE NOT enabled)`,
    );
  });
}

async function saveSource(client: Client, source: Source, mirrorUnconfirmed: boolean): Promise<void> {
  const { id, name, type, baseUrl, enabled, imageRightsConfirmed } = source;
  await client.query(
    `INSERT INTO sources (id, name, type, base_url, enabled, mirror_images) VALUES ($1, $2, $3, $4, $5, $6)
     ON CONFLICT (id) DO UPDATE SET name = excluded.name, type = excluded.type, base_url = excluded.base_url,
       next_run_at = CASE WHEN excluded.enabled AND NOT sources.enabled THEN now() ELSE sources.next_run_at END,
       enabled = excluded.enabled, mirror_images = excluded.mirror_images`,
    [id, name, type, baseUrl, enabled, imageRightsConfirmed || mirrorUnconfirmed],
  );
}
