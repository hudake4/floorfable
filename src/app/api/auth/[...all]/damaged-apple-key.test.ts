import { beforeAll, describe, expect, it, vi } from "vitest";

import { callAuth, cookieFrom, newUser, signIn, tempAccounts } from "../../../../test/accounts.ts";

tempAccounts();

describe("a damaged Apple key", () => {
  beforeAll(() => {
    vi.spyOn(console, "error").mockReturnValue();
    vi.stubEnv("APPLE_CLIENT_ID", "com.example.floorfable");
    vi.stubEnv("APPLE_TEAM_ID", "TEAM");
    vi.stubEnv("APPLE_KEY_ID", "KEY");
    vi.stubEnv("APPLE_PRIVATE_KEY", "not a key");
  });

  it("turns off Apple and nothing else", async () => {
    await newUser("still-works@example.com");
    const withEmail = await signIn({ email: "still-works@example.com" });
    const withApple = await callAuth("/sign-in/social", { provider: "apple", callbackURL: "/" });

    expect(withEmail.status).toBe(200);
    expect(cookieFrom(withEmail)).not.toBe("");
    expect(withApple.status).toBe(404);
  });
});
