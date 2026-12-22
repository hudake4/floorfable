import { APIError, createAuthMiddleware } from "better-auth/api";
import { z } from "zod";

import { EMAIL_UNAVAILABLE, explainAuthFailure, LOCKED_OUT } from "../lib/auth-messages.ts";
import { canSendEmail } from "./email.ts";
import { forgiveFailures, lockedOut, recordFailure } from "./lockout.ts";

const SIGN_IN = "/sign-in/email";
const NEEDS_EMAIL = new Set(["/sign-up/email", "/request-password-reset", "/send-verification-email"]);
const bodySchema = z.object({ email: z.string().trim().toLowerCase() });

export const beforeAuth = createAuthMiddleware(async ({ path, body }) => {
  if (NEEDS_EMAIL.has(path) && !canSendEmail()) {
    throw new APIError("SERVICE_UNAVAILABLE", describe(EMAIL_UNAVAILABLE));
  }
  if (path === SIGN_IN && lockedOut(await emailIn(body))) {
    throw new APIError("TOO_MANY_REQUESTS", describe(LOCKED_OUT));
  }
});

export const afterAuth = createAuthMiddleware(async ({ path, body, context }) => {
  if (path !== SIGN_IN) {
    return;
  }
  const email = await emailIn(body);
  const result = context.returned;
  if (!(result instanceof APIError)) {
    forgiveFailures(email);
  } else if (result.body?.code === "INVALID_EMAIL_OR_PASSWORD") {
    recordFailure(email);
  }
});

function describe(code: string): { code: string; message: string } {
  return { code, message: explainAuthFailure({ code }) };
}

async function emailIn(body: unknown): Promise<string> {
  const { data } = await bodySchema.safeParseAsync(body);
  return data?.email ?? "";
}
