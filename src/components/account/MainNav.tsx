"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import type { ReactNode } from "react";

import { FablesIcon, StudioIcon } from "../Icons.tsx";

export function MainNav({ isSignedIn }: { isSignedIn: boolean }): ReactNode {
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
        {isSignedIn && (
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
