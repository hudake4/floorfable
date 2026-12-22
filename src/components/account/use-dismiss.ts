import { useEffect, useRef } from "react";
import type { RefObject } from "react";

type Dismissable = { box: RefObject<HTMLDivElement | null>; toggle: RefObject<HTMLButtonElement | null> };

export function useDismiss(isOpen: boolean, onDismiss: () => void): Dismissable {
  const box = useRef<HTMLDivElement>(null);
  const toggle = useRef<HTMLButtonElement>(null);

  useEffect(() => {
    if (!isOpen) {
      return;
    }
    function dismissOutside({ target }: PointerEvent): void {
      if (target instanceof Node && box.current?.contains(target) !== true) {
        onDismiss();
      }
    }
    function dismissOnEscape({ key }: KeyboardEvent): void {
      if (key === "Escape") {
        onDismiss();
        toggle.current?.focus();
      }
    }
    document.addEventListener("pointerdown", dismissOutside);
    document.addEventListener("keydown", dismissOnEscape);
    return () => {
      document.removeEventListener("pointerdown", dismissOutside);
      document.removeEventListener("keydown", dismissOnEscape);
    };
  }, [isOpen, onDismiss]);

  return { box, toggle };
}
