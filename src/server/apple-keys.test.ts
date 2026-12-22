import { exportPKCS8, generateKeyPair, jwtVerify } from "jose";
import { afterEach, describe, expect, it, vi } from "vitest";

import { APPLE, openApple } from "./apple-keys.ts";

const APP = { clientId: "com.example.floorfable", teamId: "TEAM", keyId: "KEY" };

async function makeKey(algorithm: string) {
  const { publicKey, privateKey } = await generateKeyPair(algorithm, { extractable: true });
  return { publicKey, privateKey: await exportPKCS8(privateKey) };
}

describe("the secret for Apple", () => {
  afterEach(() => {
    vi.restoreAllMocks();
  });

  it("is signed the way Apple asks", async () => {
    const { publicKey, privateKey } = await makeKey("ES256");
    const { clientSecret } = openApple({ ...APP, privateKey });
    const { payload, protectedHeader } = await jwtVerify(clientSecret, publicKey, {
      issuer: "TEAM",
      subject: "com.example.floorfable",
      audience: APPLE,
    });

    expect(protectedHeader).toStrictEqual({ alg: "ES256", kid: "KEY" });
    expect(Number(payload.exp) - Number(payload.iat)).toBe(300);
  });

  it.each([
    ["not a key", Promise.resolve({ privateKey: "not a key" })],
    ["another kind of key", makeKey("EdDSA")],
  ])("turns Apple off when it's %s", async (_, damaged) => {
    const { privateKey } = await damaged;
    const complain = vi.spyOn(console, "error").mockReturnValue();

    expect(openApple({ ...APP, privateKey })).toMatchObject({ enabled: false });
    expect(complain).toHaveBeenCalledOnce();
  });
});
