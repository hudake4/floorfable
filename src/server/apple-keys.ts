import { createPrivateKey, sign } from "node:crypto";
import type { KeyObject } from "node:crypto";

export type AppleKeys = { clientId: string; teamId: string; keyId: string; privateKey: string };
type AppleClient = { clientId: string; readonly clientSecret: string; enabled: boolean };

export const APPLE = "https://appleid.apple.com";
const SECRET_SECONDS = 5 * 60;

export function openApple(keys: AppleKeys): AppleClient {
  const { clientId } = keys;
  try {
    const key = openKey(keys.privateKey);
    return {
      clientId,
      get clientSecret() {
        return signSecret(keys, key);
      },
      enabled: true,
    };
  } catch (error) {
    console.error("Signing in with Apple is off, because APPLE_PRIVATE_KEY can't be used:", error);
    return { clientId, clientSecret: "", enabled: false };
  }
}

function openKey(privateKey: string): KeyObject {
  const key = createPrivateKey(privateKey);
  if (key.asymmetricKeyDetails?.namedCurve !== "prime256v1") {
    throw new Error("Apple's keys are P-256 keys, and this is another kind.");
  }
  return key;
}

function signSecret({ clientId, teamId, keyId }: AppleKeys, key: KeyObject): string {
  const now = Math.floor(Date.now() / 1000);
  const header = { alg: "ES256", kid: keyId };
  const claims = { iss: teamId, sub: clientId, aud: APPLE, iat: now, exp: now + SECRET_SECONDS };
  const content = `${encode(header)}.${encode(claims)}`;
  const signature = sign("sha256", Buffer.from(content), { key, dsaEncoding: "ieee-p1363" });
  return `${content}.${signature.toString("base64url")}`;
}

function encode(part: object): string {
  return Buffer.from(JSON.stringify(part)).toString("base64url");
}
