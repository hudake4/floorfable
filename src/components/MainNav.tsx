"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";

export function MainNav({ signedIn }: { signedIn: boolean }) {
  const here = usePathname();
  return (
    <nav aria-label="Main">
      <ul>
        <li>
          <Link href="/" aria-current={here === "/" ? "page" : undefined}>
            Studio
          </Link>
        </li>
        {signedIn && (
          <li>
            <Link href="/#fables">Your Fables</Link>
          </li>
        )}
      </ul>
    </nav>
  );
}
