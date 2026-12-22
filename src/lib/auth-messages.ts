import { hasText } from "./has-text.ts";

export const MIN_PASSWORD = 8;
export const MAX_PASSWORD = 200;
export const LOCKED_OUT = "LOCKED_OUT";
export const EMAIL_UNAVAILABLE = "EMAIL_UNAVAILABLE";

type AuthFailure = { code?: string | undefined; status?: number | undefined };

const EXPIRED_LINK = "That link has expired or was already used. Ask for a new one.";

const MESSAGES = new Map([
  ["INVALID_EMAIL_OR_PASSWORD", "That email and password don't match."],
  ["INVALID_EMAIL", "Enter a valid email address."],
  ["PASSWORD_TOO_SHORT", `Use a password of at least ${MIN_PASSWORD} characters.`],
  ["PASSWORD_TOO_LONG", "That password is too long."],
  [LOCKED_OUT, "Too many wrong passwords for that email. Wait 15 minutes, then try again."],
  [EMAIL_UNAVAILABLE, "Email isn't set up here yet, so this can't be done with an email address."],
  ["INVALID_TOKEN", EXPIRED_LINK],
  ["TOKEN_EXPIRED", EXPIRED_LINK],
  [
    "account_not_linked",
    "There's already an account with that email. Sign in the way you did before, and check that your email is verified both here and with the service you just chose.",
  ],
  ["access_denied", "Signing in was cancelled."],
  ["email_not_found", "That service didn't share an email address, which an account needs."],
]);

export function explainAuthFailure({ code, status }: AuthFailure): string {
  const known = MESSAGES.get(code ?? "");
  if (known !== undefined) {
    return known;
  }
  if (status === 429) {
    return "Too many tries in a row. Wait a minute, then try again.";
  }
  if (status === 0) {
    return "Couldn't reach the app. Check that it's still running, then try again.";
  }
  return "Something went wrong while signing in. Try again.";
}

export function explainErrorCode(code: string | null): string | null {
  return hasText(code) ? explainAuthFailure({ code }) : null;
}
