import type { ReactNode } from "react";

export function AuthProblem({ problem }: { problem: string | null }): ReactNode {
  return (
    problem !== null && (
      <p className="account-error" role="alert">
        {problem}
      </p>
    )
  );
}
