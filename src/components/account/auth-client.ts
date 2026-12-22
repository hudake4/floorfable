import { createAuthClient } from "better-auth/client";

import { explainAuthFailure } from "../../lib/auth-messages.ts";

export const authClient = createAuthClient();

export type AuthFailure = { code?: string | undefined; status?: number | undefined };
export type AuthCall = () => Promise<{ error: AuthFailure | null }>;

export async function failureOf(call: AuthCall): Promise<AuthFailure | null> {
  try {
    const { error } = await call();
    return error;
  } catch (error) {
    console.error(error);
    return { status: 0 };
  }
}

export function explain(failure: AuthFailure): string {
  return explainAuthFailure(failure);
}
