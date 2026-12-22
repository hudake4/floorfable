"use client";

import Link from "next/link";
import type { ReactNode } from "react";

import { LogoMark } from "../Icons.tsx";
import { AccountMenu } from "./AccountMenu.tsx";
import { MainNav } from "./MainNav.tsx";
import { useSession } from "./use-session.ts";
import { VisitorLinks } from "./VisitorLinks.tsx";

export function Masthead(): ReactNode {
  const { user } = useSession();
  return (
    <header className="masthead">
      <Link href="/" aria-label="Floorfable, home">
        <LogoMark />
        <span className="wordmark" aria-hidden="true">
          Floor<span>fable</span>
        </span>
      </Link>
      {user ? (
        <>
          <MainNav />
          <AccountMenu user={user} />
        </>
      ) : (
        <VisitorLinks />
      )}
    </header>
  );
}
