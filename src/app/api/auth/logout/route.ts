import { signedOut } from "../../../../lib/auth.ts";
import { refuseOtherSites } from "../../../../lib/requests.ts";

export const runtime = "nodejs";

/** Signs out of this browser only. Other devices stay signed in. */
export async function POST(request: Request) {
  return refuseOtherSites(request) ?? signedOut(request);
}
