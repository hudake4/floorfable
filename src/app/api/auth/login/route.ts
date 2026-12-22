import { findUserByLogin, forgiveFailures, lockedOut, recordFailure, signedIn } from "../../../../lib/auth.ts";
import { signIn } from "../../../../lib/credentials.ts";
import { fail, readJson, refuseOtherSites } from "../../../../lib/requests.ts";

export const runtime = "nodejs";

/** Signs in to an existing account. */
export async function POST(request: Request) {
  const refused = refuseOtherSites(request);
  if (refused) return refused;
  const body = await readJson(request, signIn, 2_000);
  if (body instanceof Response) return body;

  if (lockedOut(body.email)) return fail(429, "Too many wrong passwords for that email. Wait 15 minutes, then try again.");
  try {
    const user = await findUserByLogin(body.email, body.password);
    if (!user) {
      recordFailure(body.email);
      // The same answer whether the email or the password was wrong, so this can't be used to find out who has an account.
      return fail(401, "That email and password don't match.");
    }
    forgiveFailures(body.email);
    return signedIn(request, user);
  } catch (error) {
    console.error(error);
    return fail(500, "Something went wrong while signing in. The terminal running the app has the details.");
  }
}
