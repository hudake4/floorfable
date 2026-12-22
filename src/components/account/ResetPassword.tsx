"use client";

import Link from "next/link";
import { useState } from "react";
import type { ReactNode } from "react";

import { explainErrorCode } from "../../lib/auth-messages.ts";
import { AccountForm } from "./AccountForm.tsx";
import { authClient } from "./auth-client.ts";
import { AuthProblem } from "./AuthProblem.tsx";
import { PasswordField } from "./PasswordField.tsx";
import { SubmitButton } from "./SubmitButton.tsx";
import { useAuthAttempt } from "./use-auth-attempt.ts";

export function ResetPassword({ token }: { token: string | null }): ReactNode {
  const [password, setPassword] = useState("");
  const [isDone, setIsDone] = useState(false);
  const { working, problem, attempt } = useAuthAttempt();

  if (token === null) {
    return (
      <div className="account-message">
        <h2>Set a new password</h2>
        <AuthProblem problem={explainErrorCode("INVALID_TOKEN")} />
        <Link href="/forgot-password">Ask for a new link</Link>
      </div>
    );
  }

  if (isDone) {
    return (
      <div className="account-message" role="status">
        <h2>Password changed</h2>
        <p>You&apos;ve been signed out everywhere. Sign in with your new password.</p>
        <Link href="/login">Sign in</Link>
      </div>
    );
  }

  async function submit(): Promise<void> {
    const failure = await attempt(async () =>
      authClient.resetPassword({ newPassword: password, token: token ?? undefined }),
    );
    setIsDone(failure === null);
  }

  return (
    <>
      <h2>Set a new password</h2>
      <AuthProblem problem={problem} />
      <AccountForm onSubmit={submit}>
        <PasswordField label="New password" isNew value={password} onChange={setPassword} />
        <SubmitButton label="Change password" working={working} />
      </AccountForm>
      <p>
        <Link href="/forgot-password">Ask for a new link</Link>
      </p>
    </>
  );
}
