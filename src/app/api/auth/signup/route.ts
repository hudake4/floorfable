import { createUser, EmailTakenError, signedIn } from "../../../../lib/auth.ts";
import { signUp } from "../../../../lib/credentials.ts";
import { fail, readJson, refuseOtherSites } from "../../../../lib/requests.ts";

export const runtime = "nodejs";

/** Makes an account and signs in to it. */
export async function POST(request: Request) {
  const refused = refuseOtherSites(request);
  if (refused) return refused;
  const body = await readJson(request, signUp, 2_000);
  if (body instanceof Response) return body;

  try {
    return signedIn(request, await createUser(body.email, body.password), 201);
  } catch (error) {
    if (error instanceof EmailTakenError) return fail(409, "There's already an account with that email. Sign in instead.");
    console.error(error);
    return fail(500, "Something went wrong while making the account. The terminal running the app has the details.");
  }
}
