import type { BetterAuthOptions } from "better-auth";
import type { GenericOAuthConfig } from "better-auth/plugins";
import { importPKCS8, SignJWT } from "jose";

import type { SignInButton } from "../lib/sign-in-button.ts";
import { findSetting } from "./env.ts";

type SocialProviders = NonNullable<BetterAuthOptions["socialProviders"]>;
type ClientKeys = { clientId: string; clientSecret: string };
type AppleKeys = { clientId: string; teamId: string; keyId: string; privateKey: string };
type Provider = { button: SignInButton; social?: SocialProviders; oidc?: GenericOAuthConfig };

const APPLE = "https://appleid.apple.com";
const APPLE_SECRET_SECONDS = 180 * 24 * 60 * 60;

export function findProviders(): Provider[] {
  return [findGoogle(), findApple(), findGitHub(), findPocketId()].filter((provider) => provider !== null);
}

export function trustedOrigins(providers: Provider[]): string[] {
  return providers.some(({ button }) => button.id === "apple") ? [APPLE] : [];
}

function findGoogle(): Provider | null {
  const google = findClientKeys("GOOGLE");
  return google && { button: { id: "google", label: "Google" }, social: { google } };
}

function findGitHub(): Provider | null {
  const github = findClientKeys("GITHUB");
  return github && { button: { id: "github", label: "GitHub" }, social: { github } };
}

function findApple(): Provider | null {
  const keys = findAppleKeys();
  return (
    keys && {
      button: { id: "apple", label: "Apple" },
      social: { apple: async () => ({ clientId: keys.clientId, clientSecret: await signAppleSecret(keys) }) },
    }
  );
}

function findPocketId(): Provider | null {
  const url = findSetting("POCKET_ID_URL");
  const keys = findClientKeys("POCKET_ID");
  if (url === null || !keys) {
    return null;
  }
  const discoveryUrl = `${url.replace(/\/$/u, "")}/.well-known/openid-configuration`;
  return {
    button: { id: "pocket-id", label: "Pocket ID" },
    oidc: { ...keys, providerId: "pocket-id", discoveryUrl, scopes: ["openid", "email", "profile"] },
  };
}

function findClientKeys(prefix: string): ClientKeys | null {
  const clientId = findSetting(`${prefix}_CLIENT_ID`);
  const clientSecret = findSetting(`${prefix}_CLIENT_SECRET`);
  return clientId !== null && clientSecret !== null ? { clientId, clientSecret } : null;
}

function findAppleKeys(): AppleKeys | null {
  const clientId = findSetting("APPLE_CLIENT_ID");
  const teamId = findSetting("APPLE_TEAM_ID");
  const keyId = findSetting("APPLE_KEY_ID");
  const privateKey = findSetting("APPLE_PRIVATE_KEY");
  if (clientId === null || teamId === null || keyId === null || privateKey === null) {
    return null;
  }
  return { clientId, teamId, keyId, privateKey: privateKey.replaceAll(String.raw`\n`, "\n") };
}

async function signAppleSecret({ clientId, teamId, keyId, privateKey }: AppleKeys): Promise<string> {
  const key = await importPKCS8(privateKey, "ES256");
  const now = Math.floor(Date.now() / 1000);
  return new SignJWT()
    .setProtectedHeader({ alg: "ES256", kid: keyId })
    .setIssuer(teamId)
    .setSubject(clientId)
    .setAudience(APPLE)
    .setIssuedAt(now)
    .setExpirationTime(now + APPLE_SECRET_SECONDS)
    .sign(key);
}

export function signInButtons(): SignInButton[] {
  return findProviders().map(({ button }) => button);
}
