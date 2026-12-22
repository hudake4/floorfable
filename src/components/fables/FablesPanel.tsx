"use client";

import { useState } from "react";
import type { ReactNode } from "react";

import { AppError } from "../app-error.ts";
import { SignedOutError } from "../signed-out-error.ts";
import { FableItem } from "./FableItem.tsx";
import { deleteFable } from "./fables-api.ts";
import { SaveFable } from "./SaveFable.tsx";
import { useFableList } from "./use-fable-list.ts";

type FablesPanelProps = {
  ownerId: string;
  shownId: string | null;
  title: string;
  busy: boolean;
  onRename: (title: string) => void;
  onSave: (asCopy: boolean) => Promise<void>;
  onOpen: (id: string) => void;
  onDeleted: (id: string) => void;
  onSignedOut: () => void;
};

type Message = { text: string; isProblem: boolean };

export function FablesPanel(props: FablesPanelProps): ReactNode {
  const { ownerId, shownId, title, busy, onRename, onSave, onOpen, onDeleted, onSignedOut } = props;
  const [message, setMessage] = useState<Message | null>(null);
  const [working, setWorking] = useState(false);
  const { status, fables, reload } = useFableList(ownerId, onSignedOut);
  const isBusy = busy || working;

  async function attempt(job: () => Promise<void>, done: string): Promise<void> {
    setWorking(true);
    setMessage(null);
    const problem = await problemOf(job, onSignedOut);
    setWorking(false);
    setMessage(problem === null ? { text: done, isProblem: false } : { text: problem, isProblem: true });
    await reload();
  }

  async function discard(id: string): Promise<void> {
    await deleteFable({ id, ownerId });
    onDeleted(id);
  }

  return (
    <section className="fables" id="fables" aria-labelledby="fables-heading">
      <h2 id="fables-heading">Your Fables</h2>
      <SaveFable
        title={title}
        isSaved={shownId !== null}
        busy={isBusy}
        onRename={onRename}
        onSave={(asCopy) => {
          void attempt(async () => onSave(asCopy), "Saved.");
        }}
      />
      {message && <PanelMessage text={message.text} isProblem={message.isProblem} />}
      {status === "failed" && (
        <PanelMessage text="Your saved Fables couldn't be loaded. Reload the page to try again." isProblem />
      )}
      {status === "loading" && <p aria-busy="true">Loading your Fables…</p>}
      {status === "ready" && fables.length === 0 && (
        <p>Nothing saved yet. Save this plan and it will be here next time you sign in.</p>
      )}
      <ul className="fable-list">
        {fables.map((fable) => (
          <FableItem
            key={fable.id}
            fable={fable}
            isShown={fable.id === shownId}
            busy={isBusy}
            onOpen={() => onOpen(fable.id)}
            onDelete={() => {
              void attempt(async () => discard(fable.id), "Deleted.");
            }}
          />
        ))}
      </ul>
    </section>
  );
}

function PanelMessage({ text, isProblem }: Message): ReactNode {
  return (
    <p className={isProblem ? "error" : "saved"} role={isProblem ? "alert" : "status"}>
      {text}
    </p>
  );
}

async function problemOf(job: () => Promise<void>, onSignedOut: () => void): Promise<string | null> {
  try {
    await job();
    return null;
  } catch (error) {
    if (error instanceof SignedOutError) {
      onSignedOut();
    }
    if (error instanceof AppError) {
      return error.message;
    }
    console.error(error);
    return "Something went wrong. Try again.";
  }
}
