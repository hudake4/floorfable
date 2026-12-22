import { beforeEach, describe, expect, it, vi } from "vitest";
import { z } from "zod";

import { auth, currentUser } from "../../../../server/auth.ts";
import { db } from "../../../../server/db.ts";
import { canSendEmail, sendEmail } from "../../../../server/email.ts";
import { recordFailure } from "../../../../server/lockout.ts";
import { callAuth, cookieFrom, newUser, signIn, signUp, tempAccounts } from "../../../../test/accounts.ts";

vi.mock(import("../../../../server/email.ts"), () => ({
  canSendEmail: vi.fn<() => boolean>(),
  sendEmail: vi.fn<typeof sendEmail>(),
}));

const bodySchema = z.record(z.string(), z.unknown());
const tokenRowSchema = z.object({ token: z.string() });

tempAccounts();

const lastEmail = () => vi.mocked(sendEmail).mock.lastCall?.[0];

function linkInEmail() {
  const link = /http\S+/u.exec(lastEmail()?.text ?? "");
  return link?.[0] ?? "";
}

async function follow(link: string) {
  const { handler } = await auth();
  return handler(new Request(link));
}

async function resetToken() {
  const page = await follow(linkInEmail());
  return new URL(page.headers.get("location") ?? "", "http://localhost").searchParams.get("token");
}

async function userWith(cookie: string) {
  return currentUser(new Headers({ cookie, host: "localhost" }));
}

async function codeOf(response: Response) {
  return { status: response.status, body: bodySchema.parse(await response.json()) };
}

describe("accounts", () => {
  beforeEach(() => {
    vi.mocked(canSendEmail).mockReturnValue(true);
    vi.mocked(sendEmail).mockClear();
  });

  it("need the link in the email before anyone can sign in", async () => {
    const created = await signUp({ email: "New@Example.com" });

    expect(created.status).toBe(200);
    expect(cookieFrom(created)).toBe("");
    await expect(signIn({ email: "new@example.com" }).then(codeOf)).resolves.toMatchObject({
      status: 403,
      body: { code: "EMAIL_NOT_VERIFIED" },
    });

    const verified = await follow(linkInEmail());

    expect(verified.headers.get("set-cookie")).toMatch(/HttpOnly; SameSite=Lax/u);
    await expect(userWith(cookieFrom(verified))).resolves.toMatchObject({ email: "new@example.com" });
  });

  it("send damaged links back to the sign-in page with a reason", async () => {
    await signUp({ email: "damaged@example.com" });
    const response = await follow(linkInEmail().replace("token=", "token=x"));

    expect(response.headers.get("location")).toBe("/login?error=INVALID_TOKEN");
  });

  it("answer the same whether or not the email is taken", async () => {
    await newUser("taken@example.com");
    const taken = await codeOf(await signUp({ email: "taken@example.com" }));

    expect(lastEmail()?.subject).toBe("You already have an account");

    const free = await codeOf(await signUp({ email: "free@example.com" }));

    expect(taken.status).toBe(free.status);
    expect(Object.keys(taken.body)).toStrictEqual(Object.keys(free.body));
  });

  it("never keep the password itself", async () => {
    await signUp({ email: "grace@example.com", password: "hopper-hopper" });
    const database = await db();
    const rows = database.prepare("SELECT * FROM accounts").all();

    expect(JSON.stringify(rows)).toContain("scrypt$");
    expect(JSON.stringify(rows)).not.toContain("hopper-hopper");
  });

  it("can't be made with a password that's too short", async () => {
    await expect(signUp({ email: "short@example.com", password: "short" }).then(codeOf)).resolves.toMatchObject({
      status: 400,
      body: { code: "PASSWORD_TOO_SHORT" },
    });
  });

  it("can't be made while no email can be sent", async () => {
    vi.mocked(canSendEmail).mockReturnValue(false);

    await expect(signUp({ email: "early@example.com" }).then(codeOf)).resolves.toMatchObject({
      status: 503,
      body: { code: "EMAIL_UNAVAILABLE" },
    });
  });
});

describe("signing in", () => {
  beforeEach(() => {
    vi.mocked(canSendEmail).mockReturnValue(true);
  });

  it("gives the same answer for a wrong password and an unknown email", async () => {
    await newUser("wrong@example.com");
    const wrong = await codeOf(await signIn({ email: "wrong@example.com", password: "the wrong one" }));
    const unknown = await codeOf(await signIn({ email: "nobody@example.com", password: "the wrong one" }));

    expect(wrong.status).toBe(401);
    expect(unknown).toStrictEqual(wrong);
  });

  it("stops after ten wrong passwords from different addresses, even with the right one", async () => {
    await newUser("guessed@example.com");
    for (let count = 0; count < 9; count++) {
      recordFailure("guessed@example.com");
    }
    await signIn({ email: "Guessed@example.com", password: "the tenth guess" });

    await expect(signIn({ email: "guessed@example.com" }).then(codeOf)).resolves.toMatchObject({
      status: 429,
      body: { code: "LOCKED_OUT" },
    });
  });

  it("is refused from other websites", async () => {
    const { cookie } = await newUser("victim@example.com");
    const elsewhere = { cookie, origin: "http://evil.example" };
    const signOut = await callAuth("/sign-out", {}, elsewhere);
    const signInAgain = await callAuth("/sign-in/email", { email: "victim@example.com", password: "x" }, elsewhere);

    expect([signOut.status, signInAgain.status]).toStrictEqual([403, 403]);
    await expect(userWith(cookie)).resolves.not.toBeNull();
  });

  it("never leads to another website", async () => {
    const response = await callAuth("/sign-in/email", {
      email: "victim@example.com",
      password: "x",
      callbackURL: "https://evil.example",
    });

    expect(response.status).toBe(403);
  });

  it("ends on the server when someone signs out, on that device only", async () => {
    const { cookie } = await newUser("bye@example.com");
    const otherDevice = cookieFrom(await signIn({ email: "bye@example.com" }));
    await callAuth("/sign-out", {}, { cookie });

    await expect(userWith(cookie)).resolves.toBeNull();
    await expect(userWith(otherDevice)).resolves.toMatchObject({ email: "bye@example.com" });
  });

  it("doesn't work with a session token copied from the database", async () => {
    await newUser("copied@example.com");
    const database = await db();
    const { token } = tokenRowSchema.parse(database.prepare("SELECT token FROM sessions LIMIT 1").get());

    await expect(userWith(`better-auth.session_token=${token}`)).resolves.toBeNull();
  });
});

describe("a forgotten password", () => {
  beforeEach(() => {
    vi.mocked(canSendEmail).mockReturnValue(true);
    vi.mocked(sendEmail).mockClear();
  });

  it("can be replaced once with the link, which signs everyone out and ends a lockout", async () => {
    const email = "forgot@example.com";
    const { cookie } = await newUser(email);
    for (let count = 0; count < 10; count++) {
      recordFailure(email);
    }
    await callAuth("/request-password-reset", { email, redirectTo: "/reset-password" });
    const token = await resetToken();
    const newPassword = "a brand new one";
    const changed = await callAuth("/reset-password", { token, newPassword });
    const again = await callAuth("/reset-password", { token, newPassword });
    const signedIn = await signIn({ email, password: newPassword });

    expect([changed.status, again.status, signedIn.status]).toStrictEqual([200, 400, 200]);
    await expect(userWith(cookie)).resolves.toBeNull();
  });

  it("doesn't reveal who has an account", async () => {
    await newUser("known@example.com");
    const known = await codeOf(await callAuth("/request-password-reset", { email: "known@example.com" }));
    const unknown = await codeOf(await callAuth("/request-password-reset", { email: "unknown@example.com" }));

    expect(unknown).toStrictEqual(known);
  });
});
