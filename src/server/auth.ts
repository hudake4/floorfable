import type { DatabaseSync } from "node:sqlite";

import { betterAuth } from "better-auth";
import type { Auth, BetterAuthOptions } from "better-auth";
import { genericOAuth } from "better-auth/plugins";

import type { User } from "../lib/user.ts";
import { findAuthAddress } from "./auth-address.ts";
import { afterAuth, beforeAuth } from "./auth-guards.ts";
import { emailAndPassword, emailVerification, tables } from "./auth-options.ts";
import { db } from "./db.ts";
import { findProviders, trustedOrigins } from "./providers.ts";

const auths = new WeakMap<DatabaseSync, Promise<Auth>>();

export async function auth(): Promise<Auth> {
  const database = await db();
  const found = auths.get(database) ?? createAuth(database);
  auths.set(database, found);
  return found;
}

export async function currentUser(headers: Headers): Promise<User | null> {
  const { api } = await auth();
  const session = await api.getSession({ headers });
  return session && { id: session.user.id, email: session.user.email };
}

async function createAuth(database: DatabaseSync): Promise<Auth> {
  const providers = findProviders();
  const socialProviders: NonNullable<BetterAuthOptions["socialProviders"]> = {};
  for (const { social } of providers) {
    Object.assign(socialProviders, social);
  }
  const options: BetterAuthOptions = {
    ...tables,
    ...(await findAuthAddress()),
    database,
    emailAndPassword,
    emailVerification,
    socialProviders,
    trustedOrigins: trustedOrigins(providers),
    hooks: { before: beforeAuth, after: afterAuth },
    advanced: { disableOriginCheck: false },
    plugins: [genericOAuth({ config: providers.flatMap(({ oidc }) => oidc ?? []) })],
  };
  return betterAuth(options);
}
