import type { Client } from "../database.ts";

export async function saveImages(client: Client, productId: string, urls: readonly string[]): Promise<void> {
  await client.query("UPDATE product_images SET active = false WHERE product_id = $1 AND NOT source_url = ANY($2)", [
    productId,
    urls,
  ]);
  await client.query(
    `INSERT INTO product_images (product_id, source_url, position) SELECT $1, url, n FROM unnest($2::text[]) WITH ORDINALITY AS u(url, n)
     ON CONFLICT (product_id, source_url) DO UPDATE SET position = excluded.position, active = true`,
    [productId, urls],
  );
}
