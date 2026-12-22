import Link from "next/link";
import type { ReactNode } from "react";

import { withNext } from "../../lib/redirect.ts";

type AuthTabsProps = { isCreating: boolean; next: string };

export function AuthTabs({ isCreating, next }: AuthTabsProps): ReactNode {
  return (
    <nav className="auth-tabs" aria-label="Account">
      <Link href={withNext("/login", next)} aria-current={isCreating ? undefined : "page"}>
        Sign in
      </Link>
      <Link href={withNext("/signup", next)} aria-current={isCreating ? "page" : undefined}>
        Create account
      </Link>
    </nav>
  );
}
