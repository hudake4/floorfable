import { Pool } from "pg";
import type { PoolClient } from "pg";

import { consoleLogger } from "./log.ts";
import { message } from "./message.ts";

export type { Pool } from "pg";
export type Client = PoolClient;

export function openPool(connectionString: string, max = 10): Pool {
  const pool = new Pool({ connectionString, max, connectionTimeoutMillis: 10_000 });
  pool.on("error", (problem) => {
    consoleLogger.warn(`An idle database connection was lost: ${message(problem)}`);
  });
  return pool;
}

export async function transaction<Result>(pool: Pool, work: (client: Client) => Promise<Result>): Promise<Result> {
  const client = await pool.connect();
  let broken: Error | null = null;
  try {
    await client.query("BEGIN");
    const result = await work(client);
    await client.query("COMMIT");
    return result;
  } catch (error) {
    broken = await rollBack(client);
    throw error;
  } finally {
    client.release(broken ?? undefined);
  }
}

async function rollBack(client: Client): Promise<Error | null> {
  try {
    await client.query("ROLLBACK");
    return null;
  } catch (error) {
    return error instanceof Error ? error : new Error(message(error));
  }
}
