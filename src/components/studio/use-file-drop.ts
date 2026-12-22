import { useEffect, useEffectEvent, useRef, useState } from "react";
import type { RefObject } from "react";

type FileDrop<Target> = { target: RefObject<Target | null>; isDropping: boolean };

export function useFileDrop<Target extends HTMLElement>(onFile: (file: File) => void): FileDrop<Target> {
  const target = useRef<Target>(null);
  const [isDropping, setIsDropping] = useState(false);

  const drop = useEffectEvent((event: DragEvent) => {
    event.preventDefault();
    setIsDropping(false);
    const file = event.dataTransfer?.files[0];
    if (file) {
      onFile(file);
    }
  });

  useEffect(() => {
    const element = target.current;
    const listeners = new AbortController();
    const { signal } = listeners;
    const enter = (event: DragEvent): void => {
      event.preventDefault();
      setIsDropping(true);
    };
    const leave = ({ relatedTarget }: DragEvent): void => {
      const isStillInside = relatedTarget instanceof Node && element?.contains(relatedTarget);
      if (isStillInside !== true) {
        setIsDropping(false);
      }
    };
    element?.addEventListener("dragover", enter, { signal });
    element?.addEventListener("dragleave", leave, { signal });
    element?.addEventListener("drop", (event) => drop(event), { signal });
    return () => listeners.abort();
  }, []);

  return { target, isDropping };
}
