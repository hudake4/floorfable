import { beforeEach, describe, expect, it, vi } from "vitest";
import { z } from "zod";

import { auth, currentUser } from "../../../../server/auth.ts";
import { db } from "../../../../server/db.ts";
import { canSendEmail, sendEmail } from "../../../../server/email.ts";
import {
  callAuth,
  cookieFrom,
  newUser,
  signIn,
  signUp,
  tempAccounts,
  tryPasswords,
} from "../../../../test/accounts.ts";
import { follow, lastEmail, linkInEmail, resetToken } from "../../../../test/mailbox.ts";

vi.mock(import("../../../../server/email.ts"), () => ({
  canSendEmail: vi.fn<() => boolean>(),
  sendEmail: vi.fn<typeof sendEmail>(),
}));

const bodySchema = z.record(z.string(), z.unknown());
const tokenRowSchema = z.object({ token: z.string() });

tempAccounts();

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
    expect(cookieFrom(created)).not.toContain("session");
    await expect(signIn({ email: "new@example.com" }).then(codeOf)).resolves.toMatchObject({
      status: 403,
      body: { code: "EMAIL_NOT_VERIFIED" },
    });

    const verified = await follow(linkInEmail(), cookieFrom(created));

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

  it("can only do what the app offers", async () => {
    const { cookie } = await newUser("changer@example.com");
    const change = { currentPassword: "correct horse battery", newPassword: "another good one" };
    const changed = await callAuth("/change-password", change, { cookie });
    const renamed = await callAuth("/update-user", { name: "Someone" }, { cookie });

    expect([changed.status, renamed.status]).toStrictEqual([404, 404]);
  });

  it("never keep the password itself", async () => {
    await signUp({ email: "grace@example.com", password: "hopper-hopper" });
    const database = await db();
    const rows = database.prepare("SELECT * FROM accounts").all();

    expect(JSON.stringify(rows)).toContain("scrypt$");
    expect(JSON.stringify(rows)).not.toContain("hopper-hopper");
  });

  it.each([
    ["INVALID_EMAIL", { email: "nowhere", password: "long enough" }],
    ["PASSWORD_TOO_SHORT", { email: "hasty@example.com", password: "short" }],
    ["PASSWORD_TOO_LONG", { email: "hasty@example.com", password: "x".repeat(201) }],
  ])("are refused for %s before a transaction opens that others would share", async (code, person) => {
    const prepare = vi.spyOn(await db(), "prepare");
    const refused = await codeOf(await signUp(person));
    const statements = prepare.mock.calls.map(([statement]) => statement.toLowerCase());
    prepare.mockRestore();

    expect(refused).toMatchObject({ status: 400, body: { code } });
    expect(statements).not.toContain("begin");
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
    await tryPasswords("guessed@example.com", 9);
    await signIn({ email: "Guessed@example.com", password: "the tenth guess" });

    await expect(signIn({ email: "guessed@example.com" }).then(codeOf)).resolves.toMatchObject({
      status: 429,
      body: { code: "LOCKED_OUT" },
    });
  });

  it("doesn't let more guesses through when they arrive all at once", async () => {
    await newUser("burst@example.com");
    const guesses = Array.from({ length: 14 }, async () => signIn({ email: "burst@example.com", password: "a guess" }));
    const responses = await Promise.all(guesses);
    const statuses = responses.map(({ status }) => status);

    expect(statuses.filter((status) => status === 401)).toHaveLength(10);
    expect(statuses.filter((status) => status === 429)).toHaveLength(4);
  });

  it.each([
    ["no password", {}],
    ["a password that isn't text", { password: 1 }],
    ["a password that's too long", { password: "x".repeat(201) }],
  ])("neither forgets nor counts guesses after a request with %s", async (name, rest) => {
    const email = `${name.replaceAll(/\W/gu, "-")}@example.com`;
    await newUser(email);
    await tryPasswords(email, 9);
    const malformed = await callAuth("/sign-in/email", { email, ...rest });
    const tenth = await signIn({ email, password: "the tenth guess" });
    const eleventh = await signIn({ email, password: "the eleventh guess" });

    expect([malformed.status, tenth.status, eleventh.status]).toStrictEqual([400, 401, 429]);
  });

  it("can't be blocked for someone by another website", async () => {
    await newUser("target@example.com");
    const { handler } = await auth();
    const attacks = Array.from({ length: 10 }, async (_, index) =>
      handler(
        new Request("http://localhost/api/auth/sign-in/email", {
          method: "POST",
          body: "email=target%40example.com&password=x",
          headers: {
            "content-type": "application/x-www-form-urlencoded",
            origin: "http://evil.example",
            "sec-fetch-site": "cross-site",
            "sec-fetch-mode": "no-cors",
            "x-forwarded-for": `10.9.0.${index + 1}`,
          },
        }),
      ),
    );
    const refused = await Promise.all(attacks);
    const owner = await signIn({ email: "target@example.com" });

    expect(new Set(refused.map(({ status }) => status))).toStrictEqual(new Set([403]));
    expect(owner.status).toBe(200);
  });

  it("sends a sign-in that went wrong at another service back to the sign-in page", async () => {
    const response = await follow("http://localhost/api/auth/callback/google?code=stolen&state=unknown");

    expect(response.headers.get("location")).toMatch(/^\/login\?error=state_/u);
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
    await tryPasswords(email, 10);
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
