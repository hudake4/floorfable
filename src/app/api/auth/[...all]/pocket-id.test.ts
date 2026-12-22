import { describe, expect, it, vi } from "vitest";
import { z } from "zod";

import { auth, currentUser } from "../../../../server/auth.ts";
import { db } from "../../../../server/db.ts";
import type { sendEmail } from "../../../../server/email.ts";
import { knownBrowser } from "../../../../server/known-browser.ts";
import { callAuth, cookieFrom, newUser, signUp, tempAccounts } from "../../../../test/accounts.ts";
import { fakePocketId } from "../../../../test/fake-pocket-id.ts";
import { follow, linkInEmail, resetToken } from "../../../../test/mailbox.ts";

vi.mock(import("../../../../server/email.ts"), () => ({
  canSendEmail: () => true,
  sendEmail: vi.fn<typeof sendEmail>(),
}));

const pocketId = fakePocketId();
tempAccounts();

const redirectSchema = z.object({ url: z.string() });
const providerSchema = z.object({ providerId: z.string() });

const prove = {
  reset: async (email: string) => {
    await callAuth("/request-password-reset", { email, redirectTo: "/reset-password" });
    await callAuth("/reset-password", { token: await resetToken(), newPassword: "set from the mailbox" });
  },
  confirm: async (email: string) => {
    const { api } = await auth();
    const database = await db();
    database
      .prepare(
        `INSERT INTO accounts (id, accountId, providerId, userId, password, createdAt, updatedAt)
         SELECT 'own', id, 'credential', id, 'x', createdAt, updatedAt FROM users WHERE email = ?`,
      )
      .run(email);
    await api.sendVerificationEmail({ body: { email }, headers: new Headers({ host: "localhost" }) });
    const { name, value } = knownBrowser(email, "http://localhost");
    await follow(linkInEmail(), `${name}=${value}`);
  },
};

async function unconfirm(email: string) {
  const database = await db();
  database.prepare("UPDATE users SET emailVerified = 0 WHERE email = ?").run(email);
}

async function providersOf(email: string) {
  const database = await db();
  const rows = database
    .prepare("SELECT providerId FROM accounts JOIN users ON users.id = userId WHERE email = ?")
    .all(email);
  return rows.map((row) => providerSchema.parse(row).providerId);
}

async function userWith(cookie: string) {
  return currentUser(new Headers({ cookie, host: "localhost" }));
}

async function signInWithPocketId({ nonce }: { nonce?: string } = {}) {
  const started = await callAuth("/sign-in/social", {
    provider: "pocket-id",
    callbackURL: "/?fable=1",
    errorCallbackURL: "/login?next=%2F%3Ffable%3D1",
  });
  const { url } = redirectSchema.parse(await started.json());
  const asked = new URL(url).searchParams;
  pocketId.nonce = nonce ?? asked.get("nonce") ?? "";
  const back = new URL(asked.get("redirect_uri") ?? "");
  back.searchParams.set("code", "code");
  back.searchParams.set("state", asked.get("state") ?? "");
  const { handler } = await auth();
  const response = await handler(new Request(back, { headers: { cookie: cookieFrom(started) } }));
  const user = await currentUser(new Headers({ cookie: cookieFrom(response), host: "localhost" }));
  return { place: response.headers.get("location"), user, callback: back.pathname, cookie: cookieFrom(response) };
}

describe("signing in with Pocket ID", () => {
  it("makes an account and goes back to where someone was", async () => {
    pocketId.profile = { sub: "1", email: "first@example.com", email_verified: true, name: "" };
    const { place, user, callback } = await signInWithPocketId();

    expect(callback).toBe("/api/auth/callback/pocket-id");
    expect(place).toBe("/?fable=1");
    expect(user?.email).toBe("first@example.com");
  });

  it("refuses an answer that was meant for another sign-in", async () => {
    pocketId.profile = { sub: "5", email: "replayed@example.com", email_verified: true, name: "Replayed" };
    const { place, user } = await signInWithPocketId({ nonce: "from another sign-in" });

    expect(place).toContain("/login?next=%2F%3Ffable%3D1&error=");
    expect(user).toBeNull();
  });

  it("refuses an answer without a signed ID token", async () => {
    pocketId.profile = { sub: "6", email: "unsigned@example.com", email_verified: true, name: "Unsigned" };
    pocketId.sendsIdToken = false;
    const { place, user } = await signInWithPocketId();
    pocketId.sendsIdToken = true;

    expect(place).toContain("/login?next=%2F%3Ffable%3D1&error=");
    expect(user).toBeNull();
  });

  it("joins an account whose email both sides have verified", async () => {
    const { cookie } = await newUser("both@example.com");
    pocketId.profile = { sub: "2", email: "both@example.com", email_verified: true, name: "Both" };
    const { user } = await signInWithPocketId();

    await expect(currentUser(new Headers({ cookie, host: "localhost" }))).resolves.toStrictEqual(user);
  });

  it("refuses to join when Pocket ID hasn't verified the email", async () => {
    await newUser("theirs@example.com");
    pocketId.profile = { sub: "3", email: "theirs@example.com", email_verified: false, name: "Theirs" };
    const { place, user } = await signInWithPocketId();

    expect(place).toBe("/login?next=%2F%3Ffable%3D1&error=account_not_linked");
    expect(user).toBeNull();
  });

  it("refuses to join when we haven't verified the email", async () => {
    await signUp({ email: "ours@example.com" });
    pocketId.profile = { sub: "4", email: "ours@example.com", email_verified: true, name: "Ours" };
    const { place, user } = await signInWithPocketId();

    expect(place).toContain("error=account_not_linked");
    expect(user).toBeNull();
  });

  it("refuses to make an account for an email Pocket ID hasn't verified", async () => {
    pocketId.profile = { sub: "7", email: "squatted@example.com", email_verified: false, name: "Stranger" };
    const { place, user } = await signInWithPocketId();

    expect(place).toContain("error=EMAIL_UNCONFIRMED_THERE");
    expect(user).toBeNull();
  });

  it.each([
    ["sets a password", "reset"],
    ["confirms the email", "confirm"],
  ] as const)("leaves nothing of an earlier stranger once the mailbox's owner %s", async (_, way) => {
    const email = `${way}@example.com`;
    pocketId.profile = { sub: way, email, email_verified: true, name: "Stranger" };
    const stranger = await signInWithPocketId();
    await unconfirm(email);
    const unconfirmed = await userWith(stranger.cookie);
    await prove[way](email);
    const after = await userWith(stranger.cookie);
    const accounts = await providersOf(email);

    expect([stranger.user?.email, unconfirmed, after]).toStrictEqual([email, null, null]);
    expect(accounts).not.toContain("pocket-id");
  });
});
