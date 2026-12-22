"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import type { ReactNode } from "react";

export function VisitorLinks(): ReactNode {
  const here = usePathname();
  return (
    <div className="account visitor">
      <Link href="/login" aria-current={here === "/login" ? "page" : undefined}>
        Sign in
      </Link>
      <Link href="/signup" aria-current={here === "/signup" ? "page" : undefined}>
        <span className="long">Create account</span>
        <span className="short" aria-hidden="true">
          Sign up
        </span>
      </Link>
    </div>
  );
}
