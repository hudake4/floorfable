import { createContext, use } from "react";

import type { User } from "../../lib/user.ts";

export type Session = { user: User | null; wasSignedOut: boolean; noteSignedOut: () => void };

export const SessionContext = createContext<Session | null>(null);

export function useSession(): Session {
  const session = use(SessionContext);
  if (!session) {
    throw new Error("useSession needs a SessionProvider around it.");
  }
  return session;
}
