import { useThree } from "@react-three/fiber";
import { memo, useState } from "react";
import type { ReactNode } from "react";

import { isWorthSoftening } from "../../../lib/pixel-budget.ts";
import { useQuality } from "../../quality/use-quality.ts";
import type { MotionRef } from "../motion.ts";
import type { RiseRef } from "../rise.ts";
import { FrameWatch } from "./FrameWatch.tsx";
import { PaceWatch } from "./PaceWatch.tsx";
import { Picture } from "./Picture.tsx";
import { PlainMotion } from "./PlainMotion.tsx";
import { useTwoPictures } from "./use-two-pictures.ts";

type EffectsProps = { motion: MotionRef; rise: RiseRef; walking: boolean; reach: number };

export const Effects = memo<EffectsProps>(EffectsView);

function EffectsView({ motion, rise, walking, reach }: EffectsProps): ReactNode {
  const isHigh = useQuality() === "high";
  const isSofter = useThree(({ size, viewport }) => isWorthSoftening(size, viewport.dpr));
  const [hasBeenSofter, setHasBeenSofter] = useState(isSofter);
  if (isSofter && !hasBeenSofter) {
    setHasBeenSofter(true);
  }
  const { sharp, soft } = useTwoPictures(motion);
  const focusReach = isHigh && !walking ? reach : null;
  return (
    <>
      <Picture ref={sharp} isHigh={isHigh} focusReach={focusReach} />
      {hasBeenSofter && <Picture ref={soft} isHigh={isHigh} focusReach={focusReach} />}
      <PlainMotion motion={motion} />
      <PaceWatch motion={motion} rise={rise} />
      <FrameWatch motion={motion} />
    </>
  );
}
