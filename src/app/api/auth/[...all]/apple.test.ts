import { decodeJwt, exportPKCS8, generateKeyPair } from "jose";
import { afterEach, beforeAll, describe, expect, it, vi } from "vitest";
import { z } from "zod";

import { itemAt } from "../../../../lib/item-at.ts";
import { auth } from "../../../../server/auth.ts";
import { callAuth, cookieFrom, tempAccounts } from "../../../../test/accounts.ts";

const YEAR = 365 * 24 * 60 * 60_000;
const redirectSchema = z.object({ url: z.string() });
const secretSchema = z.object({ exp: z.number() });

tempAccounts();

describe("signing in with Apple", () => {
  beforeAll(async () => {
    const { privateKey } = await generateKeyPair("ES256", { extractable: true });
    vi.stubEnv("APPLE_CLIENT_ID", "com.example.floorfable");
    vi.stubEnv("APPLE_TEAM_ID", "TEAM");
    vi.stubEnv("APPLE_KEY_ID", "KEY");
    vi.stubEnv("APPLE_PRIVATE_KEY", await exportPKCS8(privateKey));
  });

  afterEach(() => {
    vi.useRealTimers();
    vi.unstubAllGlobals();
  });

  it("still sends a fresh secret when the app has run for a year", async () => {
    const { handler } = await auth();
    const nextYear = Date.now() + YEAR;
    vi.useFakeTimers({ now: nextYear, toFake: ["Date"] });
    const askApple = vi
      .fn<typeof fetch>()
      .mockResolvedValue(Response.json({ error: "invalid_grant" }, { status: 400 }));
    vi.stubGlobal("fetch", askApple);
    const started = await callAuth("/sign-in/social", { provider: "apple", callbackURL: "/" });
    const { url } = redirectSchema.parse(await started.json());
    const state = String(new URL(url).searchParams.get("state"));
    await handler(
      new Request(`http://localhost/api/auth/callback/apple?code=code&state=${state}`, {
        headers: { cookie: cookieFrom(started) },
      }),
    );
    const [, request] = itemAt(askApple.mock.calls, 0);
    const sent = z.instanceof(URLSearchParams).parse(request?.body);
    const { exp } = secretSchema.parse(decodeJwt(String(sent.get("client_secret"))));

    expect(exp).toBe(Math.floor(nextYear / 1000) + 300);
  });
});
