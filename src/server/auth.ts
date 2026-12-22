import type { DatabaseSync } from "node:sqlite";

import { betterAuth } from "better-auth";
import type { Auth, BetterAuthOptions } from "better-auth";
import { genericOAuth } from "better-auth/plugins";

import type { User } from "../lib/user.ts";
import { findAuthAddress } from "./auth-address.ts";
import { afterAuth, beforeAuth } from "./auth-guards.ts";
import { advanced, emailAndPassword, emailVerification, tables } from "./auth-options.ts";
import { db } from "./db.ts";
import { findProviders, trustedOrigins } from "./providers.ts";
import { answerSignUpAgain, prepareConfirmation, sendConfirmation } from "./unconfirmed-accounts.ts";

const auths = new WeakMap<DatabaseSync, Promise<Auth>>();

export async function auth(): Promise<Auth> {
  const database = await db();
  const made = auths.get(database) ?? createAuth(database);
  auths.set(database, made);
  try {
    return await made;
  } catch (error) {
    auths.delete(database);
    throw error;
  }
}

export async function currentUser(headers: Headers): Promise<User | null> {
  const { api } = await auth();
  const session = await api.getSession({ headers });
  if (session?.user.emailVerified !== true) {
    return null;
  }
  return { id: session.user.id, email: session.user.email };
}

async function createAuth(database: DatabaseSync): Promise<Auth> {
  const providers = findProviders();
  const socialProviders: NonNullable<BetterAuthOptions["socialProviders"]> = {};
  for (const { social } of providers) {
    Object.assign(socialProviders, social);
  }
  const made: Auth = betterAuth<BetterAuthOptions>({
    ...tables,
    ...(await findAuthAddress()),
    database,
    emailAndPassword: {
      ...emailAndPassword,
      onExistingUserSignUp: async ({ user }, request) =>
        answerSignUpAgain({ api: made.api, user, headers: new Headers(request?.headers) }),
    },
    emailVerification: {
      ...emailVerification,
      sendVerificationEmail: async ({ user, url }, request) =>
        sendConfirmation({ api: made.api, user, headers: new Headers(request?.headers) }, url),
      beforeEmailVerification: async (user, request) =>
        prepareConfirmation({ api: made.api, user, headers: new Headers(request?.headers) }),
    },
    socialProviders,
    trustedOrigins: trustedOrigins(providers),
    hooks: { before: beforeAuth, after: afterAuth },
    advanced: advanced(),
    onAPIError: { errorURL: "/login" },
    plugins: [genericOAuth({ config: providers.flatMap(({ oidc }) => oidc ?? []) })],
  });
  await made.$context;
  return made;
}
