"use client";

import { useCallback, useId, useState } from "react";
import type { ReactNode } from "react";

import type { User } from "../../lib/user.ts";
import { ChevronIcon } from "../Icons.tsx";
import { AccountPanel } from "./AccountPanel.tsx";
import { useDismiss } from "./use-dismiss.ts";

export function AccountMenu({ user }: { user: User }): ReactNode {
  const id = useId();
  const [isOpen, setIsOpen] = useState(false);
  const close = useCallback(() => setIsOpen(false), []);
  const { box, toggle } = useDismiss(isOpen, close);

  return (
    <div className="account" ref={box}>
      <button
        ref={toggle}
        type="button"
        className="account-button"
        aria-expanded={isOpen}
        aria-controls={id}
        onClick={() => setIsOpen(!isOpen)}
      >
        <span className="avatar" aria-hidden="true">
          {user.email.charAt(0).toUpperCase()}
        </span>
        <span className="who">{user.email}</span>
        <ChevronIcon />
        <span className="sr-only">Account</span>
      </button>
      {isOpen && <AccountPanel id={id} user={user} onClose={close} />}
    </div>
  );
}
