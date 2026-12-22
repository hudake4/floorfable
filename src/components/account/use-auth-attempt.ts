import { useState } from "react";

import { explain, failureOf } from "./auth-client.ts";
import type { AuthCall, AuthFailure } from "./auth-client.ts";

type AuthAttempt = {
  working: boolean;
  problem: string | null;
  attempt: (call: AuthCall) => Promise<AuthFailure | null>;
};

export function useAuthAttempt(firstProblem: string | null = null): AuthAttempt {
  const [working, setWorking] = useState(false);
  const [problem, setProblem] = useState(firstProblem);

  async function attempt(call: AuthCall): Promise<AuthFailure | null> {
    setWorking(true);
    setProblem(null);
    const failure = await failureOf(call);
    setWorking(false);
    setProblem(failure && explain(failure));
    return failure;
  }

  return { working, problem, attempt };
}
