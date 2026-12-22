import type { BetterAuthOptions } from "better-auth";
import type { GenericOAuthConfig } from "better-auth/plugins";

import { hasText } from "../lib/has-text.ts";
import type { SignInButton } from "../lib/sign-in-button.ts";
import { APPLE, openApple } from "./apple-keys.ts";
import type { AppleKeys } from "./apple-keys.ts";
import { findSetting } from "./env.ts";

type SocialProviders = NonNullable<BetterAuthOptions["socialProviders"]>;
type ClientKeys = { clientId: string; clientSecret: string };
type Provider = { button: SignInButton; social?: SocialProviders; oidc?: GenericOAuthConfig };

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
      social: { apple: () => openApple(keys) },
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
    oidc: {
      ...keys,
      providerId: "pocket-id",
      discoveryUrl,
      scopes: ["openid", "email", "profile"],
      requireIdTokenVerification: true,
      accountSubject: ({ tokens, profile }) => (hasText(tokens.idToken) ? (profile.sub ?? "") : ""),
    },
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

export function signInButtons(): SignInButton[] {
  return findProviders().map(({ button }) => button);
}
