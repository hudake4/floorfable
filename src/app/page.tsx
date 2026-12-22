import { cookies } from "next/headers";
import { Studio } from "../components/Studio.tsx";
import { SESSION_COOKIE, userForToken } from "../lib/auth.ts";

export default async function Page() {
  const token = (await cookies()).get(SESSION_COOKIE)?.value;
  let user = null;
  try {
    user = userForToken(token);
  } catch (error) {
    // Accounts being out of order shouldn't stop anyone looking at a plan.
    console.error("Couldn't look up who is signed in:", error);
  }
  return <Studio user={user} />;
}
