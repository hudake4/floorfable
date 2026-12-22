import Link from "next/link";
import { useRouter } from "next/navigation";
import type { ReactNode } from "react";

import type { User } from "../../lib/user.ts";
import { AlertIcon, FablesIcon, SignOutIcon } from "../Icons.tsx";
import { authClient } from "./auth-client.ts";
import { useAuthAttempt } from "./use-auth-attempt.ts";

type AccountPanelProps = { id: string; user: User; onClose: () => void };

export function AccountPanel({ id, user, onClose }: AccountPanelProps): ReactNode {
  const router = useRouter();
  const { working, problem, attempt } = useAuthAttempt();

  async function signOut(): Promise<void> {
    const failure = await attempt(async () => authClient.signOut());
    if (!failure) {
      onClose();
      router.refresh();
    }
  }

  return (
    <div className="account-panel" id={id}>
      <div className="account-head">
        <span className="avatar large" aria-hidden="true">
          {user.email.charAt(0).toUpperCase()}
        </span>
        <p>
          <span>Signed in as</span>
          <strong>{user.email}</strong>
        </p>
      </div>
      <Link href="/#fables" onClick={onClose}>
        <FablesIcon />
        <span>
          Your Fables
          <small>Saved floor plans</small>
        </span>
      </Link>
      <button
        type="button"
        className="sign-out"
        disabled={working}
        onClick={() => {
          void signOut();
        }}
      >
        <SignOutIcon />
        <span>{working ? "Signing out…" : "Sign out"}</span>
      </button>
      {problem !== null && (
        <p className="panel-error" role="alert">
          <AlertIcon />
          Couldn&apos;t sign out. Try again.
        </p>
      )}
    </div>
  );
}
