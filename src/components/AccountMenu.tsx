"use client";

import Link from "next/link";
import { usePathname, useRouter } from "next/navigation";
import { useEffect, useId, useRef, useState } from "react";
import type { User } from "../lib/auth.ts";
import { api, ApiError } from "../lib/client-api.ts";
import { AlertIcon, ChevronIcon, FablesIcon, SignOutIcon } from "./icons.tsx";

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
        <Link href="/login" className="ghost" aria-current={here === "/login" ? "page" : undefined}>
          Sign in
        </Link>
        <Link href="/signup" className="cta" aria-current={here === "/signup" ? "page" : undefined}>
          <span className="long">Create account</span>
          <span className="short" aria-hidden="true">
            Sign up
          </span>
        </Link>
      </div>
    );
  }

  const initial = user.email[0]!.toUpperCase();
  return (
    <div className="account" ref={box}>
      <button ref={toggle} type="button" className="account-button" aria-expanded={open} aria-controls={id} onClick={() => setOpen(!open)}>
        <span className="avatar" aria-hidden="true">
          {initial}
        </span>
        <span className="who">{user.email}</span>
        <ChevronIcon className="chevron" width="1em" height="1em" />
        <span className="sr-only">Account</span>
      </button>
      {open && (
        <div className="account-panel" id={id}>
          <div className="account-head">
            <span className="avatar large" aria-hidden="true">
              {initial}
            </span>
            <p>
              <span>Signed in as</span>
              <strong>{user.email}</strong>
            </p>
          </div>
          <Link href="/#fables" onClick={() => setOpen(false)}>
            <FablesIcon />
            <span>
              Your Fables
              <small>Saved floor plans</small>
            </span>
          </Link>
          <button type="button" className="sign-out" disabled={working} onClick={() => void signOut()}>
            <SignOutIcon />
            <span>{working ? "Signing out…" : "Sign out"}</span>
          </button>
          {error && (
            <p className="panel-error" role="alert">
              <AlertIcon />
              {error}
            </p>
          )}
        </div>
      )}
    </div>
  );
}
