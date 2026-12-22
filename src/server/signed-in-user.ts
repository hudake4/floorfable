import { headers } from "next/headers";

import type { User } from "../lib/user.ts";
import { currentUser } from "./auth.ts";

export async function signedInUser(): Promise<User | null> {
  const requestHeaders = await headers();
  try {
    return await currentUser(requestHeaders);
  } catch (error) {
    console.error("Couldn't look up who is signed in:", error);
    return null;
  }
}
