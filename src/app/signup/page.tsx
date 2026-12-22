import type { Metadata } from "next";
import { redirect } from "next/navigation";
import type { ReactNode } from "react";

import { AuthForm } from "../../components/account/AuthForm.tsx";
import { AuthPage } from "../../components/account/AuthPage.tsx";
import { explainErrorCode } from "../../lib/auth-messages.ts";
import { firstValue, safeNext } from "../../lib/redirect.ts";
import type { SearchParam } from "../../lib/redirect.ts";
import { signInButtons } from "../../server/providers.ts";
import { signedInUser } from "../../server/signed-in-user.ts";

type PageProps = { searchParams: Promise<Record<string, SearchParam>> };

export const metadata: Metadata = { title: "Create an account · Floorfable" };

export default async function SignupPage({ searchParams }: PageProps): Promise<ReactNode> {
  const { next: wantedPage, error } = await searchParams;
  const next = safeNext(wantedPage);
  if (await signedInUser()) {
    redirect(next);
  }
  const problem = explainErrorCode(firstValue(error));
  return (
    <AuthPage>
      <AuthForm isCreating next={next} buttons={signInButtons()} problem={problem} />
    </AuthPage>
  );
}
