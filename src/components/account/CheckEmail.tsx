"use client";

import { useState } from "react";
import type { ReactNode } from "react";

import type { AuthCall } from "./auth-client.ts";
import { AuthProblem } from "./AuthProblem.tsx";
import { useAuthAttempt } from "./use-auth-attempt.ts";

type CheckEmailProps = { children: ReactNode; onResend: AuthCall; onBack: () => void };

export function CheckEmail({ children, onResend, onBack }: CheckEmailProps): ReactNode {
  const [wasResent, setWasResent] = useState(false);
  const { working, problem, attempt } = useAuthAttempt();

  async function resend(): Promise<void> {
    const failure = await attempt(onResend);
    setWasResent(failure === null);
  }

  return (
    <div className="account-message" role="status">
      <h2>Check your email</h2>
      <p>{children}</p>
      <AuthProblem problem={problem} />
      {wasResent && <p>Sent again.</p>}
      <p className="account-links">
        <button
          type="button"
          className="link"
          disabled={working}
          onClick={() => {
            void resend();
          }}
        >
          Send it again
        </button>
        <button type="button" className="link" onClick={onBack}>
          Use a different email
        </button>
      </p>
    </div>
  );
}
