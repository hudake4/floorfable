import { invalidate } from "@react-three/fiber";
import { useEffect } from "react";
import type { RefObject } from "react";

import type { EntryRef } from "./entry.ts";
import { turnLook } from "./look.ts";
import type { Look } from "./look.ts";
import { isHeldBy } from "./use-mouse-look.ts";

const RADIANS_PER_PIXEL = 0.004;

export function useDragToLook(canvas: HTMLCanvasElement, look: RefObject<Look>, entry: EntryRef): void {
  useEffect(() => {
    const listeners = new AbortController();
    const { signal } = listeners;

    const grab = ({ pointerId }: PointerEvent): void => {
      if (!isHeldBy(canvas)) {
        canvas.setPointerCapture(pointerId);
      }
      entry.current.skip = true;
      invalidate();
    };
    const drag = ({ pointerId, movementX, movementY }: PointerEvent): void => {
      if (isHeldBy(canvas) || !canvas.hasPointerCapture(pointerId)) {
        return;
      }
      entry.current.skip = true;
      turnLook(look, movementX * RADIANS_PER_PIXEL, movementY * RADIANS_PER_PIXEL);
      invalidate();
    };

    canvas.addEventListener("pointerdown", grab, { signal });
    canvas.addEventListener("pointermove", drag, { signal });
    canvas.style.touchAction = "none";
    return () => listeners.abort();
  }, [canvas, look, entry]);
}
