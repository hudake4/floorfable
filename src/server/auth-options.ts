import type { BetterAuthOptions } from "better-auth";

import { MAX_PASSWORD, MIN_PASSWORD } from "../lib/auth-messages.ts";
import { runInBackground } from "./background.ts";
import { sendEmail } from "./email.ts";
import { forgetPasswordTries } from "./lockout.ts";
import { checkPassword, hashPassword } from "./passwords.ts";
import { dropResetLinks } from "./replaced-passwords.ts";
import { findTrustedProxies } from "./trusted-proxies.ts";
import { confirmEmail, refuseUnconfirmedEmail, removeStrangers } from "./unconfirmed-accounts.ts";

const SESSION_SECONDS = 30 * 24 * 60 * 60;

export const tables = {
  user: { modelName: "users", validateUserInfo: refuseUnconfirmedEmail },
  session: { modelName: "sessions", expiresIn: SESSION_SECONDS, disableSessionRefresh: true },
  verification: { modelName: "verifications" },
  account: { modelName: "accounts", encryptOAuthTokens: true },
  rateLimit: { enabled: true, storage: "database", modelName: "rate_limits" },
} satisfies BetterAuthOptions;

export const emailAndPassword = {
  enabled: true,
  requireEmailVerification: true,
  minPasswordLength: MIN_PASSWORD,
  maxPasswordLength: MAX_PASSWORD,
  revokeSessionsOnPasswordReset: true,
  password: { hash: hashPassword, verify: async ({ password, hash }) => checkPassword(password, hash) },
  sendResetPassword: async ({ user, url }) =>
    sendEmail({
      to: user.email,
      subject: user.emailVerified ? "Reset your password" : "Choose a password to finish creating your account",
      text: `Choose a new password: ${url}\nIf you didn't ask for this, ignore it.`,
    }),
  onPasswordReset: async ({ user }) => {
    if (!user.emailVerified) {
      await removeStrangers(user.id);
      await confirmEmail(user.id);
    }
    await dropResetLinks(user.id);
    await forgetPasswordTries(user.email);
    runInBackground(
      sendEmail({
        to: user.email,
        subject: "Your password was changed",
        text: "Everyone signed in to your account was signed out. If this wasn't you, choose Forgot password to take it back.",
      }),
    );
  },
} satisfies BetterAuthOptions["emailAndPassword"];

export const emailVerification = {
  autoSignInAfterVerification: true,
  sendOnSignIn: true,
} satisfies BetterAuthOptions["emailVerification"];

export function advanced(): NonNullable<BetterAuthOptions["advanced"]> {
  return {
    disableOriginCheck: false,
    ipAddress: { trustedProxies: findTrustedProxies() },
    backgroundTasks: { handler: runInBackground },
  };
}
