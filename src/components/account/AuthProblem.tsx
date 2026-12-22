import type { ReactNode } from "react";

import { AlertIcon } from "../Icons.tsx";

export function AuthProblem({ problem }: { problem: string | null }): ReactNode {
  return (
    problem !== null && (
      <p className="auth-error" role="alert">
        <AlertIcon />
        {problem}
      </p>
    )
  );
}
