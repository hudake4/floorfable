import type { ReactNode } from "react";

import { StudioFrame } from "../../components/studio/StudioFrame.tsx";
import { requireSignedIn } from "../../server/signed-in-user.ts";

export default async function StudioPage(): Promise<ReactNode> {
  return <StudioFrame user={await requireSignedIn("/")} />;
}
