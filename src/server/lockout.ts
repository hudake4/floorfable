import { db } from "./db.ts";
import { fingerprint } from "./fingerprint.ts";

const WINDOW_MS = 15 * 60_000;
const MAX_TRIES = 10;

export async function startPasswordTry(email: string, now = Date.now()): Promise<boolean> {
  const database = await db();
  database.prepare("DELETE FROM password_tries WHERE since <= ?").run(now - WINDOW_MS);
  const { changes } = database
    .prepare(
      `INSERT INTO password_tries (person, count, since) VALUES (?, 1, ?)
       ON CONFLICT (person) DO UPDATE SET count = count + 1, since = excluded.since WHERE count < ?`,
    )
    .run(fingerprint(email), now, MAX_TRIES);
  return changes === 1;
}

export async function forgetPasswordTries(email: string): Promise<void> {
  const database = await db();
  database.prepare("DELETE FROM password_tries WHERE person = ?").run(fingerprint(email));
}
