import Link from "next/link";
import type { ReactNode } from "react";

import type { User } from "../../lib/user.ts";
import { LogoMark } from "../Icons.tsx";
import { AccountMenu } from "./AccountMenu.tsx";
import { MainNav } from "./MainNav.tsx";
import { VisitorLinks } from "./VisitorLinks.tsx";

export function Masthead({ user }: { user: User | null }): ReactNode {
  return (
    <header className="masthead">
      <Link href="/" aria-label="Floorfable, home">
        <LogoMark />
        <span className="wordmark" aria-hidden="true">
          Floor<span>fable</span>
        </span>
      </Link>
      <MainNav isSignedIn={user !== null} />
      {user ? <AccountMenu user={user} /> : <VisitorLinks />}
    </header>
  );
}
