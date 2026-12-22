import type { AuthContext } from "better-auth";
import { APIError, createAuthMiddleware, formCsrfMiddleware, isAPIError } from "better-auth/api";
import { z } from "zod";

import { EMAIL_UNAVAILABLE, explainAuthFailure, LOCKED_OUT, MAX_PASSWORD, MIN_PASSWORD } from "../lib/auth-messages.ts";
import { canSendEmail } from "./email.ts";
import { knownBrowser } from "./known-browser.ts";
import { forgetPasswordTries, startPasswordTry } from "./lockout.ts";
import { endIfPasswordWasReplaced } from "./replaced-passwords.ts";

const SIGN_IN = "/sign-in/email";
const SIGN_UP = "/sign-up/email";
const IN_USE = new Set([
  SIGN_IN,
  SIGN_UP,
  "/sign-in/social",
  "/callback/:id",
  "/sign-out",
  "/get-session",
  "/verify-email",
  "/send-verification-email",
  "/request-password-reset",
  "/reset-password/:token",
  "/reset-password",
]);
const NEEDS_EMAIL = new Set([SIGN_UP, "/request-password-reset", "/send-verification-email"]);
const PASSWORD_PATHS = new Set([SIGN_IN, SIGN_UP]);
const RIGHT_PASSWORD_BUT_UNVERIFIED = "EMAIL_NOT_VERIFIED";
const triedSchema = z.object({ email: z.email(), password: z.string().max(MAX_PASSWORD) });
type PasswordTry = z.infer<typeof triedSchema>;
type Outcome = Pick<AuthContext, "newSession"> & { returned?: unknown };

const newAccountSchema = z.object({
  email: z.email("INVALID_EMAIL"),
  password: z.string("INVALID_PASSWORD").min(MIN_PASSWORD, "PASSWORD_TOO_SHORT").max(MAX_PASSWORD, "PASSWORD_TOO_LONG"),
});

export const beforeAuth = createAuthMiddleware(async (call) => {
  const { path } = call;
  if (!IN_USE.has(path)) {
    throw new APIError("NOT_FOUND");
  }
  if (NEEDS_EMAIL.has(path) && !canSendEmail()) {
    throw new APIError("SERVICE_UNAVAILABLE", describe(EMAIL_UNAVAILABLE));
  }
  if (path === SIGN_UP) {
    refuseUnusable(call.body);
  }
  if (path !== SIGN_IN) {
    return;
  }
  await formCsrfMiddleware(call);
  const tried = findTry(call.body);
  if (tried && !(await startPasswordTry(tried.email))) {
    throw new APIError("TOO_MANY_REQUESTS", describe(LOCKED_OUT));
  }
});

export const afterAuth = createAuthMiddleware(async (call) => {
  const { path, context } = call;
  const tried = PASSWORD_PATHS.has(path) ? findTry(call.body) : null;
  if (!tried) {
    return;
  }
  if (path === SIGN_IN) {
    await settleTry(tried, context);
  }
  if (isUnverified(context.returned) || (path === SIGN_UP && !isAPIError(context.returned))) {
    const { name, value, options } = knownBrowser(tried.email, context.baseURL);
    call.setCookie(name, value, options);
  }
});

async function settleTry({ email, password }: PasswordTry, { newSession, returned }: Outcome): Promise<void> {
  if (newSession && (await endIfPasswordWasReplaced({ ...newSession.session, password }))) {
    throw new APIError("UNAUTHORIZED", describe("INVALID_EMAIL_OR_PASSWORD"));
  }
  if (newSession || isUnverified(returned)) {
    await forgetPasswordTries(email);
  }
}

function refuseUnusable(body: unknown): void {
  const problem = newAccountSchema.safeParse(body).error?.issues[0];
  if (problem) {
    throw new APIError("BAD_REQUEST", describe(problem.message));
  }
}

function isUnverified(result: unknown): boolean {
  return isAPIError(result) && result.body?.code === RIGHT_PASSWORD_BUT_UNVERIFIED;
}

function describe(code: string): { code: string; message: string } {
  return { code, message: explainAuthFailure({ code }) };
}

function findTry(body: unknown): PasswordTry | null {
  return triedSchema.safeParse(body).data ?? null;
}
