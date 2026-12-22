import { invalidate, useFrame } from "@react-three/fiber";
import { useMemo, useRef } from "react";
import type { ReactNode } from "react";

import { RISE_SECONDS } from "../../lib/plan/rise.ts";
import { CameraPlace } from "./camera-place.ts";
import type { MotionRef } from "./motion.ts";
import type { RiseRef } from "./rise.ts";

const AFTER_CAMERA = -0.5;
const REST_MILLISECONDS = 200;

export function MotionWatch({ motion, rise }: { motion: MotionRef; rise: RiseRef }): ReactNode {
  const place = useMemo(() => new CameraPlace(), []);
  const lastMove = useRef(0);

  useFrame(({ camera }) => {
    const now = performance.now();
    if (place.follow(camera) || rise.current.seconds < RISE_SECONDS) {
      lastMove.current = now;
      motion.current.isMoving = true;
    } else if (now - lastMove.current >= REST_MILLISECONDS) {
      motion.current.isMoving = false;
    }
    if (motion.current.isMoving) {
      invalidate();
    }
  }, AFTER_CAMERA);

  return null;
}
