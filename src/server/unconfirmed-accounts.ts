import type { Auth, BetterAuthOptions, User } from "better-auth";
import { APIError } from "better-auth/api";
import { z } from "zod";

import { EMAIL_UNCONFIRMED_THERE, PASSWORD_NEEDED } from "../lib/auth-messages.ts";
import { runInBackground } from "./background.ts";
import { db } from "./db.ts";
import { sendEmail } from "./email.ts";
import { isKnownBrowser } from "./known-browser.ts";

type Recipient = { api: Auth["api"]; user: User; headers: Headers };
type ValidateUserInfo = NonNullable<NonNullable<BetterAuthOptions["user"]>["validateUserInfo"]>;

const standingSchema = z.object({ isConfirmed: z.number(), hasPassword: z.number() });

export const refuseUnconfirmedEmail: ValidateUserInfo = ({ user, source }) =>
  source.method === "oauth" && user.emailVerified !== true ? { error: EMAIL_UNCONFIRMED_THERE } : undefined;

export async function answerSignUpAgain({ api, user, headers }: Recipient): Promise<void> {
  if (await dropUnconfirmedPassword(user.id)) {
    await sendPasswordLink({ api, user, headers });
    return;
  }
  await sendEmail({
    to: user.email,
    subject: "You already have an account",
    text: "Someone tried to create an account with this email. If it was you, sign in instead, or choose Forgot password.",
  });
}

export async function sendConfirmation(recipient: Recipient, url: string): Promise<void> {
  const { user } = recipient;
  const { hasPassword } = await standingOf(user.id);
  if (hasPassword === 0) {
    runInBackground(sendPasswordLink(recipient));
    return;
  }
  runInBackground(
    sendEmail({
      to: user.email,
      subject: "Verify your email",
      text: `Finish creating your account: ${url}\nIf you didn't ask for this, don't open the link.`,
    }),
  );
}

export async function prepareConfirmation(recipient: Recipient): Promise<void> {
  const { user, headers } = recipient;
  const { hasPassword } = await standingOf(user.id);
  if (hasPassword === 0 || !isKnownBrowser(user.email, headers)) {
    runInBackground(sendPasswordLink(recipient));
    throw new APIError("FOUND", undefined, { location: `/login?error=${PASSWORD_NEEDED}` });
  }
  await removeStrangers(user.id);
}

export async function removeStrangers(userId: string): Promise<void> {
  const database = await db();
  database.prepare("DELETE FROM accounts WHERE userId = ? AND providerId <> 'credential'").run(userId);
  database.prepare("DELETE FROM sessions WHERE userId = ?").run(userId);
}

export async function confirmEmail(userId: string): Promise<void> {
  const database = await db();
  database.prepare("UPDATE users SET emailVerified = 1 WHERE id = ?").run(userId);
}

async function dropUnconfirmedPassword(userId: string): Promise<boolean> {
  const { isConfirmed } = await standingOf(userId);
  if (isConfirmed === 1) {
    return false;
  }
  const database = await db();
  database
    .prepare(
      `DELETE FROM accounts WHERE userId = ? AND providerId = 'credential'
       AND (SELECT emailVerified FROM users WHERE id = accounts.userId) = 0`,
    )
    .run(userId);
  return true;
}

async function standingOf(userId: string): Promise<z.infer<typeof standingSchema>> {
  const database = await db();
  const row = database
    .prepare(
      `SELECT emailVerified AS isConfirmed,
       EXISTS (SELECT 1 FROM accounts WHERE userId = users.id AND providerId = 'credential') AS hasPassword
       FROM users WHERE id = ?`,
    )
    .get(userId);
  return standingSchema.parse(row);
}

async function sendPasswordLink({ api, user, headers }: Recipient): Promise<void> {
  await api.requestPasswordReset({ body: { email: user.email, redirectTo: "/reset-password" }, headers });
}
