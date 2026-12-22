"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useId, useState, type FormEvent } from "react";
import { api, ApiError, jsonBody } from "../lib/client-api.ts";
import { AuthArt } from "./AuthArt.tsx";
import { AlertIcon, ArrowIcon, CheckIcon, EyeIcon, EyeOffIcon, LockIcon, MailIcon } from "./icons.tsx";

const MIN_PASSWORD = 8;

/** The sign-in and create-account form, on its own page. `next` is a place on this site, already checked. */
export function AuthForm({ creating, next }: { creating: boolean; next: string }) {
  const router = useRouter();
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [shown, setShown] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [working, setWorking] = useState(false);
  const id = useId();
  // Going from one form to the other keeps the way back.
  const query = next === "/" ? "" : `?next=${encodeURIComponent(next)}`;
  const longEnough = password.length >= MIN_PASSWORD;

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
    <main className="auth">
      <aside className="auth-art">
        <div className="auth-art-copy">
          <p className="eyebrow">Your Fables</p>
          <p className="headline">{creating ? "Keep every plan you’ve walked through." : "Pick up where you left the plan."}</p>
          <p className="motto">Walk through your floor plan.</p>
        </div>
        <AuthArt />
      </aside>

      <section className="auth-panel">
        <div className="auth-column">
          <nav className="auth-tabs" aria-label="Account">
            <Link href={`/login${query}`} aria-current={creating ? undefined : "page"}>
              Sign in
            </Link>
            <Link href={`/signup${query}`} aria-current={creating ? "page" : undefined}>
              Create account
            </Link>
          </nav>

          <form className="auth-form" onSubmit={submit}>
            <header>
              <h1>{creating ? "Create your account" : "Welcome back"}</h1>
              <p>{creating ? "Save floor plans as Fables, with your settings, and come back to them any time." : "Sign in to open your saved Fables."}</p>
            </header>

            <div className="field">
              <label htmlFor={`${id}-email`}>Email</label>
              <div className="control">
                <MailIcon />
                <input
                  id={`${id}-email`}
                  type="email"
                  name="email"
                  placeholder="you@example.com"
                  autoComplete="username"
                  required
                  autoFocus
                  value={email}
                  onChange={(e) => setEmail(e.target.value)}
                />
              </div>
            </div>

            <div className="field">
              <label htmlFor={`${id}-password`}>Password</label>
              <div className="control">
                <LockIcon />
                <input
                  id={`${id}-password`}
                  type={shown ? "text" : "password"}
                  name="password"
                  autoComplete={creating ? "new-password" : "current-password"}
                  required
                  minLength={creating ? MIN_PASSWORD : undefined}
                  aria-describedby={creating ? `${id}-rules` : undefined}
                  value={password}
                  onChange={(e) => setPassword(e.target.value)}
                />
                <button type="button" className="reveal" aria-pressed={shown} aria-label="Show password" onClick={() => setShown(!shown)}>
                  {shown ? <EyeOffIcon /> : <EyeIcon />}
                </button>
              </div>
              {creating && (
                <p id={`${id}-rules`} className="rule" data-met={longEnough}>
                  <CheckIcon />
                  At least {MIN_PASSWORD} characters
                </p>
              )}
            </div>

            {error && (
              <p className="auth-error" role="alert">
                <AlertIcon />
                {error}
              </p>
            )}

            <button type="submit" className="primary" disabled={working}>
              {working ? (
                <>
                  <span className="spinner" aria-hidden="true" />
                  One moment…
                </>
              ) : (
                <>
                  {creating ? "Create account" : "Sign in"}
                  <ArrowIcon />
                </>
              )}
            </button>
          </form>

          <p className="auth-fine">
            No account needed to try it. <Link href="/">Open the studio</Link>
          </p>
        </div>
      </section>
    </main>
  );
}
