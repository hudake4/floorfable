import { useFrame, useThree } from "@react-three/fiber";
import { useEffect, useMemo } from "react";
import type { ReactNode } from "react";

import type { MotionRef } from "../motion.ts";
import { isDrawnPlainly, stepInUse } from "../pace-in-use.ts";
import { PlainPicture } from "./plain-picture.ts";

const WITH_EFFECTS = 1;

export function PlainMotion({ motion }: { motion: MotionRef }): ReactNode {
  const gl = useThree((state) => state.gl);
  const camera = useThree((state) => state.camera);
  const picture = useMemo(() => new PlainPicture(gl, camera), [gl, camera]);
  useEffect(() => () => picture.dispose(), [picture]);

  useFrame(({ scene }) => {
    if (isDrawnPlainly(motion)) {
      picture.draw(scene, camera, stepInUse());
    }
  }, WITH_EFFECTS);

  return null;
}
