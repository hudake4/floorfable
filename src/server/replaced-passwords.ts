import { z } from "zod";

import { db } from "./db.ts";
import { checkPassword } from "./passwords.ts";

type SignIn = { userId: string; token: string; password: string };

const credentialSchema = z.object({ password: z.string() });

export async function endIfPasswordWasReplaced({ userId, token, password }: SignIn): Promise<boolean> {
  const database = await db();
  const row = database
    .prepare("SELECT password FROM accounts WHERE userId = ? AND providerId = 'credential'")
    .get(userId);
  const stored = credentialSchema.safeParse(row).data?.password ?? "";
  if (await checkPassword(password, stored)) {
    return false;
  }
  database.prepare("DELETE FROM sessions WHERE token = ?").run(token);
  return true;
}

export async function dropResetLinks(userId: string): Promise<void> {
  const database = await db();
  database.prepare("DELETE FROM verifications WHERE value = ? AND identifier LIKE 'reset-password:%'").run(userId);
}
