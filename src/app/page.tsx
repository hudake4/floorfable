import { Studio } from "../components/Studio.tsx";
import { signedInUser } from "../lib/current-user.ts";

export default async function Page() {
  return <Studio user={await signedInUser()} />;
}
