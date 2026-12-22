"use client";

import Link from "next/link";
import { useState } from "react";
import type { ReactNode } from "react";

import { withNext } from "../../lib/redirect.ts";
import type { SignInButton } from "../../lib/sign-in-button.ts";
import { authClient } from "./auth-client.ts";
import { AuthProblem } from "./AuthProblem.tsx";
import { AuthTabs } from "./AuthTabs.tsx";
import { CheckEmail } from "./CheckEmail.tsx";
import { CredentialsForm } from "./CredentialsForm.tsx";
import { ProviderButtons } from "./ProviderButtons.tsx";
import { useAuthAttempt } from "./use-auth-attempt.ts";

type AuthFormProps = { isCreating: boolean; next: string; buttons: SignInButton[]; problem: string | null };

export function AuthForm({ isCreating, next, buttons, problem: firstProblem }: AuthFormProps): ReactNode {
  const [credentials, setCredentials] = useState({ email: "", password: "" });
  const [isEmailSent, setIsEmailSent] = useState(false);
  const { working, problem, attempt } = useAuthAttempt(firstProblem);
  const email = credentials.email.trim();
  const callbackURL = withNext("/login", next);

  async function submit(): Promise<void> {
    const details = { ...credentials, email, callbackURL };
    const failure = await attempt(async () =>
      isCreating
        ? authClient.signUp.email({ ...details, name: email.replace(/@.*$/u, "") })
        : authClient.signIn.email(details),
    );
    setIsEmailSent(failure ? failure.code === "EMAIL_NOT_VERIFIED" : isCreating);
  }

  if (isEmailSent) {
    return (
      <CheckEmail
        onResend={async () => authClient.sendVerificationEmail({ email, callbackURL })}
        onBack={() => setIsEmailSent(false)}
      >
        We sent a link to <strong>{email}</strong>. Open it to finish signing in.
      </CheckEmail>
    );
  }

  return (
    <>
      <AuthTabs isCreating={isCreating} next={next} />
      <AuthHeading isCreating={isCreating} />
      <AuthProblem problem={problem} />
      <ProviderButtons
        buttons={buttons}
        next={next}
        working={working}
        onAttempt={(call) => {
          void attempt(call);
        }}
      />
      <CredentialsForm
        isCreating={isCreating}
        working={working}
        credentials={credentials}
        onChange={setCredentials}
        onSubmit={submit}
      />
      <p className="auth-fine">
        No account needed for the sample home. <Link href="/">Open the studio</Link>
      </p>
    </>
  );
}

function AuthHeading({ isCreating }: { isCreating: boolean }): ReactNode {
  return (
    <header>
      <h1>{isCreating ? "Create your account" : "Welcome back"}</h1>
      <p>
        {isCreating
          ? "Walk through your own floor plans, and save them as Fables."
          : "Sign in to walk through your own floor plans."}
      </p>
    </header>
  );
}
