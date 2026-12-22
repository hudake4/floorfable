import { useFrame } from "@react-three/fiber";
import { useEffect, useRef } from "react";
import type { ReactNode } from "react";

import { FRAMES_TO_JUDGE, isTooSlow } from "../../../lib/quality.ts";
import { lowerQuality, mayLowerQuality } from "../../quality/use-quality.ts";
import type { MotionRef } from "../motion.ts";

const NOT_WAITING = 0;

export function FrameWatch({ motion }: { motion: MotionRef }): ReactNode {
  const times = useRef<number[]>([]);
  const last = useRef(0);
  const waiting = useRef(NOT_WAITING);

  useEffect(() => () => cancelAnimationFrame(waiting.current), []);

  function waitTwoRefreshes(): void {
    cancelAnimationFrame(waiting.current);
    waiting.current = requestAnimationFrame(() => {
      waiting.current = requestAnimationFrame(() => {
        waiting.current = NOT_WAITING;
      });
    });
  }

  useFrame(() => {
    if (motion.current.isMoving || !mayLowerQuality()) {
      return;
    }
    const now = performance.now();
    if (waiting.current !== NOT_WAITING) {
      times.current = [...times.current, now - last.current].slice(-FRAMES_TO_JUDGE);
    }
    last.current = now;
    waitTwoRefreshes();
    if (isTooSlow(times.current)) {
      lowerQuality();
    }
  });

  return null;
}
