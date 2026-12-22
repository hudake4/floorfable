"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useEffect, useState } from "react";
import type { User } from "../lib/auth.ts";
import { api, ApiError } from "../lib/client-api.ts";
import type { FableSummary } from "../lib/fables.ts";

type Props = {
  user: User | null;
  /** The Fable on show, if it came from or has been saved to the account. */
  current: string | null;
  title: string;
  onTitle: (title: string) => void;
  /** Saves what's on show. Throws an error that says why if it can't. */
  onSave: (asCopy: boolean) => Promise<void>;
  onOpen: (id: string) => void;
  /** Changes whenever a Fable is saved, so the list reloads. */
  saves: number;
  /** A plan is being opened or read. */
  busy: boolean;
};

const dateFormat = new Intl.DateTimeFormat(undefined, { dateStyle: "medium" });
const SIGNED_OUT = "You were signed out. Sign in again to carry on.";

/** Saving what's on show, and the Fables saved before. Signing in and out happens in the masthead and on the login page. */
export function FablesPanel({ user, current, title, onTitle, onSave, onOpen, saves, busy }: Props) {
  const router = useRouter();
  const [message, setMessage] = useState<{ text: string; problem: boolean } | null>(null);
  const [working, setWorking] = useState(false);

  /** The sign-in has run out. Redraws the page and masthead for a visitor, and says why. */
  function expired() {
    setMessage({ text: SIGNED_OUT, problem: true });
    router.refresh();
  }

  async function attempt(job: () => Promise<string>) {
    setWorking(true);
    setMessage(null);
    try {
      setMessage({ text: await job(), problem: false });
    } catch (error) {
      if (error instanceof ApiError && error.status === 401) return expired();
      if (!(error instanceof ApiError)) console.error(error);
      setMessage({ text: error instanceof ApiError ? error.message : "Something went wrong. Try again.", problem: true });
    } finally {
      setWorking(false);
    }
  }

  if (!user) {
    return (
      <section className="fables" id="fables" aria-labelledby="fables-heading">
        <h2 id="fables-heading">Your Fables</h2>
        <p>Save a floor plan as a Fable, with your settings, and come back to it later on any device.</p>
        <div className="actions">
          <Link href="/login" className="primary">
            Sign in
          </Link>
          <Link href="/signup" className="secondary">
            Create an account
          </Link>
        </div>
        {message?.problem && (
          <p className="error" role="alert">
            {message.text}
          </p>
        )}
      </section>
    );
  }

  return (
    <section className="fables" id="fables" aria-labelledby="fables-heading">
      <h2 id="fables-heading">Your Fables</h2>

      <div className="save">
        <label htmlFor="fable-name">Name</label>
        <input id="fable-name" type="text" value={title} maxLength={80} onChange={(e) => onTitle(e.target.value)} />
        <div className="actions">
          <button
            type="button"
            className="primary"
            disabled={working || busy || !title.trim()}
            onClick={() => attempt(async () => (await onSave(false), current ? "Saved." : "Saved as a Fable."))}
          >
            {current ? "Save changes" : "Save as a Fable"}
          </button>
          {current && (
            <button
              type="button"
              className="secondary"
              disabled={working || busy || !title.trim()}
              onClick={() => attempt(async () => (await onSave(true), "Saved as a new Fable."))}
            >
              Save a copy
            </button>
          )}
        </div>
        <p>Saves the plan, the name and your settings: units, and the sun.</p>
        {message && (
          <p className={message.problem ? "error" : "saved"} role={message.problem ? "alert" : "status"}>
            {message.text}
          </p>
        )}
      </div>

      <FableList current={current} saves={saves} busy={busy} onOpen={onOpen} onProblem={(text) => setMessage({ text, problem: true })} onSignedOut={expired} />
    </section>
  );
}

function FableList({
  current,
  saves,
  busy,
  onOpen,
  onProblem,
  onSignedOut,
}: {
  current: string | null;
  saves: number;
  busy: boolean;
  onOpen: (id: string) => void;
  onProblem: (text: string) => void;
  onSignedOut: () => void;
}) {
  const [fables, setFables] = useState<FableSummary[] | null>(null);
  const [failed, setFailed] = useState(false);
  const [asking, setAsking] = useState<string | null>(null);

  useEffect(() => {
    const controller = new AbortController();
    setFailed(false);
    api<{ fables: FableSummary[] }>("/api/fables", { signal: controller.signal }).then(
      (result) => setFables(result.fables),
      (error) => {
        if (controller.signal.aborted) return;
        if (error instanceof ApiError && error.status === 401) onSignedOut();
        else setFailed(true);
      },
    );
    return () => controller.abort();
    // The list is fetched again whenever something is saved, and not when the parent's callbacks change.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [saves]);

  async function remove(id: string) {
    setAsking(null);
    try {
      await api(`/api/fables/${id}`, { method: "DELETE" });
      setFables((now) => now && now.filter((f) => f.id !== id));
    } catch (error) {
      if (error instanceof ApiError && error.status === 404) setFables((now) => now && now.filter((f) => f.id !== id));
      else if (error instanceof ApiError && error.status === 401) onSignedOut();
      else onProblem(error instanceof ApiError ? error.message : "That Fable couldn't be deleted. Try again.");
    }
  }

  if (failed)
    return (
      <p className="error" role="alert">
        Your saved Fables couldn't be loaded. Reload the page to try again.
      </p>
    );
  if (!fables) return <p aria-busy="true">Loading your Fables…</p>;
  if (fables.length === 0) return <p>Nothing saved yet. Save this plan and it will be here next time you sign in.</p>;

  return (
    <ul className="fable-list">
      {fables.map((fable) => (
        <li key={fable.id} aria-current={fable.id === current ? "true" : undefined}>
          <button type="button" className="open" disabled={busy} onClick={() => onOpen(fable.id)}>
            <strong>{fable.title}</strong>
            <span>{fable.id === current ? "On show" : `Saved ${dateFormat.format(fable.updatedAt)}`}</span>
          </button>
          {asking === fable.id ? (
            <span className="sure">
              <button type="button" className="danger" onClick={() => void remove(fable.id)}>
                Delete
              </button>
              <button type="button" className="link" onClick={() => setAsking(null)}>
                Keep
              </button>
            </span>
          ) : (
            <button type="button" className="link" aria-label={`Delete ${fable.title}`} onClick={() => setAsking(fable.id)}>
              Delete
            </button>
          )}
        </li>
      ))}
    </ul>
  );
}
