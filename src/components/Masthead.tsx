import Link from "next/link";
import { signedInUser } from "../lib/current-user.ts";
import { AccountMenu } from "./AccountMenu.tsx";
import { MainNav } from "./MainNav.tsx";

/** The bar across the top of every page: where you are, where you can go, and whose account this is. */
export async function Masthead() {
  const user = await signedInUser();
  return (
    <header className="masthead">
      <Link href="/" className="brand">
        Floorfable
      </Link>
      <MainNav signedIn={user !== null} />
      <AccountMenu user={user} />
    </header>
  );
}
