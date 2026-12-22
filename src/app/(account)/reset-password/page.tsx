import type { Metadata } from "next";
import type { ReactNode } from "react";

import { ResetPassword } from "../../../components/account/ResetPassword.tsx";
import { firstValue } from "../../../lib/redirect.ts";
import type { SearchParam } from "../../../lib/redirect.ts";

type PageProps = { searchParams: Promise<Record<string, SearchParam>> };

export const metadata: Metadata = { title: "Set a new password · Floorfable", referrer: "no-referrer" };

export default async function ResetPasswordPage({ searchParams }: PageProps): Promise<ReactNode> {
  const { token } = await searchParams;
  return <ResetPassword token={firstValue(token)} />;
}
