import type { ReactNode } from "react";

import { Studio } from "../components/studio/Studio.tsx";
import { signedInUser } from "../server/signed-in-user.ts";

export default async function Page(): Promise<ReactNode> {
  return <Studio user={await signedInUser()} />;
}
