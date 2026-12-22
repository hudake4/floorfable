"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { FablesIcon, StudioIcon } from "./icons.tsx";

export function MainNav({ signedIn }: { signedIn: boolean }) {
  const here = usePathname();
  return (
    <nav className="main-nav" aria-label="Main">
      <ul>
        <li>
          <Link href="/" aria-current={here === "/" ? "page" : undefined}>
            <StudioIcon />
            Studio
          </Link>
        </li>
        {signedIn && (
          <li>
            <Link href="/#fables">
              <FablesIcon />
              Your Fables
            </Link>
          </li>
        )}
      </ul>
    </nav>
  );
}
