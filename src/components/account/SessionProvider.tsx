"use client";

import { useMemo, useState } from "react";
import type { ReactNode } from "react";

import type { User } from "../../lib/user.ts";
import { SessionContext } from "./use-session.ts";

export function SessionProvider({ user, children }: { user: User | null; children: ReactNode }): ReactNode {
  const [hasEnded, setHasEnded] = useState(false);
  const session = useMemo(
    () => ({
      user: hasEnded ? null : user,
      wasSignedOut: hasEnded && user !== null,
      noteSignedOut: () => setHasEnded(true),
    }),
    [user, hasEnded],
  );
  return <SessionContext value={session}>{children}</SessionContext>;
}
