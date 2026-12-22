import { describe, expect, it } from "vitest";
import { z } from "zod";

import { auth, currentUser } from "../../../../server/auth.ts";
import { callAuth, cookieFrom, newUser, signUp, tempAccounts } from "../../../../test/accounts.ts";
import { fakePocketId } from "../../../../test/fake-pocket-id.ts";

const pocketId = fakePocketId();
tempAccounts();

const redirectSchema = z.object({ url: z.string() });

async function signInWithPocketId() {
  const started = await callAuth("/sign-in/social", {
    provider: "pocket-id",
    callbackURL: "/?fable=1",
    errorCallbackURL: "/login?next=%2F%3Ffable%3D1",
  });
  const { url } = redirectSchema.parse(await started.json());
  const asked = new URL(url).searchParams;
  const back = new URL(asked.get("redirect_uri") ?? "");
  back.searchParams.set("code", "code");
  back.searchParams.set("state", asked.get("state") ?? "");
  const { handler } = await auth();
  const response = await handler(new Request(back, { headers: { cookie: cookieFrom(started) } }));
  const user = await currentUser(new Headers({ cookie: cookieFrom(response), host: "localhost" }));
  return { place: response.headers.get("location"), user, callback: back.pathname };
}

describe("signing in with Pocket ID", () => {
  it("makes an account and goes back to where someone was", async () => {
    pocketId.profile = { sub: "1", email: "first@example.com", email_verified: true, name: "" };
    const { place, user, callback } = await signInWithPocketId();

    expect(callback).toBe("/api/auth/callback/pocket-id");
    expect(place).toBe("/?fable=1");
    expect(user?.email).toBe("first@example.com");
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
});
