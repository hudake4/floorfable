"use client";

import Link from "next/link";
import { usePathname, useRouter } from "next/navigation";
import { useEffect, useId, useRef, useState } from "react";
import type { User } from "../lib/auth.ts";
import { api, ApiError } from "../lib/client-api.ts";

/** Sign in and create-account links for a visitor, or the account menu for someone signed in. */
export function AccountMenu({ user }: { user: User | null }) {
  const router = useRouter();
  const here = usePathname();
  const [open, setOpen] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [working, setWorking] = useState(false);
  const box = useRef<HTMLDivElement>(null);
  const toggle = useRef<HTMLButtonElement>(null);
  const id = useId();

  // Closes on a click anywhere else, or on Escape (and puts focus back where it started).
  useEffect(() => {
    if (!open) return;
    const away = (e: PointerEvent) => !box.current?.contains(e.target as Node) && setOpen(false);
    const escape = (e: KeyboardEvent) => {
      if (e.key !== "Escape") return;
      setOpen(false);
      toggle.current?.focus();
    };
    document.addEventListener("pointerdown", away);
    document.addEventListener("keydown", escape);
    return () => {
      document.removeEventListener("pointerdown", away);
      document.removeEventListener("keydown", escape);
    };
  }, [open]);

  async function signOut() {
    setWorking(true);
    setError(null);
    try {
      await api("/api/auth/logout", { method: "POST" });
      setOpen(false);
      // Redraws the page and this bar for a visitor.
      router.refresh();
    } catch (cause) {
      setError(cause instanceof ApiError ? cause.message : "Couldn't sign out. Try again.");
    } finally {
      setWorking(false);
    }
  }

  if (!user) {
    return (
      <div className="account">
        <Link href="/login" aria-current={here === "/login" ? "page" : undefined}>
          Sign in
        </Link>
        <Link href="/signup" className="cta" aria-current={here === "/signup" ? "page" : undefined}>
          Create account
        </Link>
      </div>
    );
  }

  return (
    <div className="account" ref={box}>
      <button ref={toggle} type="button" className="account-button" aria-expanded={open} aria-controls={id} onClick={() => setOpen(!open)}>
        <span className="avatar" aria-hidden="true">
          {user.email[0]!.toUpperCase()}
        </span>
        <span className="who">{user.email}</span>
        <span className="sr-only">Account</span>
      </button>
      {open && (
        <div className="account-panel" id={id}>
          <p>
            Signed in as <strong>{user.email}</strong>
          </p>
          <Link href="/#fables" onClick={() => setOpen(false)}>
            Your Fables
          </Link>
          <button type="button" disabled={working} onClick={() => void signOut()}>
            Sign out
          </button>
          {error && (
            <p className="error" role="alert">
              {error}
            </p>
          )}
        </div>
      )}
    </div>
  );
}
