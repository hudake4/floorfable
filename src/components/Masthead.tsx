import Link from "next/link";
import { signedInUser } from "../lib/current-user.ts";
import { AccountMenu } from "./AccountMenu.tsx";
import { LogoMark } from "./icons.tsx";
import { MainNav } from "./MainNav.tsx";

/** The bar across the top of every page: where you are, where you can go, and whose account this is. */
export async function Masthead() {
  const user = await signedInUser();
  return (
    <header className="masthead">
      <Link href="/" className="brand" aria-label="Floorfable, home">
        <LogoMark />
        <span className="wordmark" aria-hidden="true">
          Floor<span>fable</span>
        </span>
      </Link>
      <MainNav signedIn={user !== null} />
      <AccountMenu user={user} />
    </header>
  );
}
