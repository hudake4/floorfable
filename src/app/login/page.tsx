import type { Metadata } from "next";
import { redirect } from "next/navigation";
import { AuthForm } from "../../components/AuthForm.tsx";
import { signedInUser } from "../../lib/current-user.ts";
import { safeNext } from "../../lib/redirect.ts";

export const metadata: Metadata = { title: "Sign in · Floorfable" };

export default async function LoginPage({ searchParams }: { searchParams: Promise<{ [key: string]: string | string[] | undefined }> }) {
  const next = safeNext((await searchParams).next);
  if (await signedInUser()) redirect(next);
  return <AuthForm creating={false} next={next} />;
}
