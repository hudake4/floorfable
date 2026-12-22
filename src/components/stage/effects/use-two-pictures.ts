import type { EffectComposer } from "postprocessing";
import { useCallback, useRef } from "react";
import type { RefCallback } from "react";

import type { MotionRef } from "../motion.ts";
import { isDrawnPlainly } from "../pace-in-use.ts";
import { drawOnlyWhen, shrink } from "./two-pictures.ts";

type TwoPictures = { sharp: RefCallback<EffectComposer>; soft: RefCallback<EffectComposer> };

export function useTwoPictures(motion: MotionRef): TwoPictures {
  const hasSoft = useRef(false);

  const sharp = useCallback(
    (composer: EffectComposer | null) => {
      if (composer) {
        composer.outputBuffer.samples = 0;
        drawOnlyWhen(composer, () => !isDrawnPlainly(motion) && !(hasSoft.current && motion.current.isMoving));
      }
    },
    [motion],
  );

  const soft = useCallback(
    (composer: EffectComposer | null) => {
      hasSoft.current = Boolean(composer);
      if (composer) {
        composer.outputBuffer.samples = 0;
        shrink(composer);
        drawOnlyWhen(composer, () => motion.current.isMoving && !isDrawnPlainly(motion));
      }
    },
    [motion],
  );

  return { sharp, soft };
}
