"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useId, useState, type FormEvent } from "react";
import { api, ApiError, jsonBody } from "../lib/client-api.ts";

/** The sign-in and create-account form, on its own page. `next` is a place on this site, already checked. */
export function AuthForm({ creating, next }: { creating: boolean; next: string }) {
  const router = useRouter();
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [working, setWorking] = useState(false);
  const id = useId();
  // Going from one form to the other keeps the way back.
  const other = `${creating ? "/login" : "/signup"}${next === "/" ? "" : `?next=${encodeURIComponent(next)}`}`;

  async function submit(event: FormEvent) {
    event.preventDefault();
    setWorking(true);
    setError(null);
    try {
      await api(`/api/auth/${creating ? "signup" : "login"}`, { method: "POST", ...jsonBody({ email, password }) });
      router.replace(next);
      // The masthead and the page were drawn for a visitor who wasn't signed in.
      router.refresh();
    } catch (cause) {
      if (!(cause instanceof ApiError)) console.error(cause);
      setError(cause instanceof ApiError ? cause.message : "Something went wrong. Try again.");
      setWorking(false);
    }
  }

  return (
    <main className="auth-page">
      <form className="auth-card" onSubmit={submit}>
        <h1>{creating ? "Create your account" : "Sign in"}</h1>
        <p>{creating ? "Save floor plans as Fables, with your settings, and come back to them any time." : "Welcome back. Your Fables are waiting."}</p>

        <label htmlFor={`${id}-email`}>Email</label>
        <input id={`${id}-email`} type="email" name="email" autoComplete="username" required autoFocus value={email} onChange={(e) => setEmail(e.target.value)} />

        <label htmlFor={`${id}-password`}>Password</label>
        <input
          id={`${id}-password`}
          type="password"
          name="password"
          autoComplete={creating ? "new-password" : "current-password"}
          required
          minLength={creating ? 8 : undefined}
          aria-describedby={creating ? `${id}-rules` : undefined}
          value={password}
          onChange={(e) => setPassword(e.target.value)}
        />
        {creating && (
          <p id={`${id}-rules`} className="hint-text">
            At least 8 characters.
          </p>
        )}

        {error && (
          <p className="error" role="alert">
            {error}
          </p>
        )}
        <button type="submit" className="primary" disabled={working}>
          {working ? "One moment…" : creating ? "Create account" : "Sign in"}
        </button>

        <p className="switch-form">
          {creating ? "Already have an account?" : "New to Floorfable?"} <Link href={other}>{creating ? "Sign in" : "Create an account"}</Link>
        </p>
      </form>
    </main>
  );
}
