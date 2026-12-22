import { useFrame } from "@react-three/fiber";
import { useMemo } from "react";
import type { ReactNode } from "react";

import { FrameGaps } from "../../../lib/frame-gaps.ts";
import { loadAt, MOVING_PICTURES } from "../../../lib/pixel-budget.ts";
import { RISE_SECONDS } from "../../../lib/plan/rise.ts";
import { lowerQuality, mayLowerQuality } from "../../quality/use-quality.ts";
import type { MotionRef } from "../motion.ts";
import { isSlowMachine, reportFrames } from "../pace-in-use.ts";
import type { RiseRef } from "../rise.ts";

export function PaceWatch({ motion, rise }: { motion: MotionRef; rise: RiseRef }): ReactNode {
  const gaps = useMemo(() => new FrameGaps(), []);

  useFrame(({ gl, size }) => {
    if (!motion.current.isMoving || rise.current.seconds < RISE_SECONDS) {
      gaps.pause();
      if (!motion.current.isMoving && isSlowMachine() && mayLowerQuality()) {
        lowerQuality();
      }
      return;
    }
    gaps.follow(performance.now());
    const time = gaps.judge();
    if (time !== null) {
      reportFrames(
        time,
        MOVING_PICTURES.map((_, step) => loadAt(step, size, gl.getPixelRatio())),
      );
    }
  });

  return null;
}
