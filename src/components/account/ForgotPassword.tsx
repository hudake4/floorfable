"use client";

import Link from "next/link";
import { useState } from "react";
import type { ReactNode } from "react";

import { AccountForm } from "./AccountForm.tsx";
import { authClient } from "./auth-client.ts";
import type { AuthCall } from "./auth-client.ts";
import { AuthProblem } from "./AuthProblem.tsx";
import { CheckEmail } from "./CheckEmail.tsx";
import { EmailField } from "./EmailField.tsx";
import { SubmitButton } from "./SubmitButton.tsx";
import { useAuthAttempt } from "./use-auth-attempt.ts";

export function ForgotPassword(): ReactNode {
  const [email, setEmail] = useState("");
  const [isSent, setIsSent] = useState(false);
  const { working, problem, attempt } = useAuthAttempt();
  const askForLink: AuthCall = async () =>
    authClient.requestPasswordReset({ email: email.trim(), redirectTo: "/reset-password" });

  async function submit(): Promise<void> {
    const failure = await attempt(askForLink);
    setIsSent(failure === null);
  }

  if (isSent) {
    return (
      <CheckEmail onResend={askForLink} onBack={() => setIsSent(false)}>
        If <strong>{email.trim()}</strong> has an account, a link to set a new password is on its way.
      </CheckEmail>
    );
  }

  return (
    <>
      <header>
        <h1>Forgot your password?</h1>
        <p>Enter your email and we&apos;ll send a link to set a new one.</p>
      </header>
      <AuthProblem problem={problem} />
      <AccountForm onSubmit={submit}>
        <EmailField value={email} onChange={setEmail} />
        <SubmitButton label="Send the link" working={working} />
      </AccountForm>
      <p className="auth-fine">
        <Link href="/login">Back to sign in</Link>
      </p>
    </>
  );
}
