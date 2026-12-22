import { cookies } from "next/headers";
import { SESSION_COOKIE, userForToken, type User } from "./auth.ts";

/** Whoever is signed in on this page request, for server components. */
export async function signedInUser(): Promise<User | null> {
  const token = (await cookies()).get(SESSION_COOKIE)?.value;
  try {
    return userForToken(token);
  } catch (error) {
    // Accounts being out of order shouldn't stop anyone looking at a plan.
    console.error("Couldn't look up who is signed in:", error);
    return null;
  }
}
