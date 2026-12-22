import { invalidate } from "@react-three/fiber";
import { useEffect } from "react";

import type { EntryRef } from "./entry.ts";
import type { HeldActions, WalkAction } from "./walk-actions.ts";

const KEY_ACTIONS = new Map<string, WalkAction>([
  ["KeyW", "forward"],
  ["ArrowUp", "forward"],
  ["KeyS", "back"],
  ["ArrowDown", "back"],
  ["KeyA", "left"],
  ["KeyD", "right"],
  ["ArrowLeft", "turn-left"],
  ["ArrowRight", "turn-right"],
  ["ShiftLeft", "run"],
  ["ShiftRight", "run"],
]);

export function useWalkKeys(held: HeldActions, entry: EntryRef, onLeave: () => void): void {
  useEffect(() => {
    const actions = held.current;
    const listeners = new AbortController();
    const { signal } = listeners;

    const press = (event: KeyboardEvent): void => {
      if (event.key === "Escape") {
        freeMouseOr(onLeave);
        return;
      }
      const action = KEY_ACTIONS.get(event.code);
      if (!action || isUsingFormControl(event) || hasModifier(event)) {
        return;
      }
      if (action !== "run") {
        event.preventDefault();
        entry.current.skip = true;
      }
      actions.add(action);
      invalidate();
    };
    const release = (event: KeyboardEvent): void => {
      const action = KEY_ACTIONS.get(event.code);
      if (action) {
        actions.delete(action);
        invalidate();
      }
    };

    globalThis.addEventListener("keydown", press, { signal });
    globalThis.addEventListener("keyup", release, { signal });
    globalThis.addEventListener("blur", () => actions.clear(), { signal });
    return () => {
      actions.clear();
      listeners.abort();
    };
  }, [held, entry, onLeave]);
}

function freeMouseOr(leave: () => void): void {
  if (document.pointerLockElement) {
    document.exitPointerLock();
  } else {
    leave();
  }
}

function isUsingFormControl({ target }: KeyboardEvent): boolean {
  return target instanceof HTMLInputElement || target instanceof HTMLSelectElement;
}

function hasModifier({ metaKey, ctrlKey, altKey }: KeyboardEvent): boolean {
  return metaKey || ctrlKey || altKey;
}
