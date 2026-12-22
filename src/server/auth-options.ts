import type { BetterAuthOptions } from "better-auth";

import { MAX_PASSWORD, MIN_PASSWORD } from "../lib/auth-messages.ts";
import { sendEmail } from "./email.ts";
import { forgiveFailures } from "./lockout.ts";
import { checkPassword, hashPassword } from "./passwords.ts";

const SESSION_SECONDS = 30 * 24 * 60 * 60;

export const tables = {
  user: { modelName: "users" },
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
      subject: "Reset your password",
      text: `Choose a new password: ${url}\nIf you didn't ask for this, ignore it.`,
    }),
  onPasswordReset: async ({ user }) => {
    forgiveFailures(user.email);
    await sendEmail({
      to: user.email,
      subject: "Your password was changed",
      text: "Everyone signed in to your account was signed out. If this wasn't you, choose Forgot password to take it back.",
    });
  },
  onExistingUserSignUp: async ({ user }) =>
    sendEmail({
      to: user.email,
      subject: "You already have an account",
      text: "Someone tried to create an account with this email. If it was you, sign in instead, or choose Forgot password.",
    }),
} satisfies BetterAuthOptions["emailAndPassword"];

export const emailVerification = {
  autoSignInAfterVerification: true,
  sendOnSignIn: true,
  sendVerificationEmail: async ({ user, url }) =>
    sendEmail({
      to: user.email,
      subject: "Verify your email",
      text: `Finish creating your account: ${url}\nIf you didn't ask for this, don't open the link.`,
    }),
} satisfies BetterAuthOptions["emailVerification"];
