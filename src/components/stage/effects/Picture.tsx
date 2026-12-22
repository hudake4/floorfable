import { useThree } from "@react-three/fiber";
import { EffectComposer, N8AO, ToneMapping } from "@react-three/postprocessing";
import { ToneMappingMode } from "postprocessing";
import type { Effect, EffectComposer as Composer } from "postprocessing";
import { useEffect, useMemo } from "react";
import type { ReactNode, Ref } from "react";

import { asPerspective } from "../perspective.ts";
import { FilmColor } from "./film-color.ts";
import { HomeFocus } from "./home-focus.ts";
import { WindowGlow } from "./window-glow.ts";

type PictureProps = { ref: Ref<Composer>; isHigh: boolean; focusReach: number | null };
type CornerShadows = { autoDetectTransparency: boolean; configuration: { transparencyAware: boolean } };

export function Picture({ ref, isHigh, focusReach }: PictureProps): ReactNode {
  return (
    <EffectComposer ref={ref} multisampling={4}>
      <N8AO
        ref={ignoreGlass}
        aoRadius={0.7}
        distanceFalloff={0.5}
        intensity={1.9}
        aoSamples={isHigh ? 32 : 16}
        denoiseSamples={8}
        denoiseRadius={12}
        halfRes
      />
      {focusReach !== null && <Focus reach={focusReach} />}
      {isHigh && <Glow />}
      <ToneMapping mode={ToneMappingMode.ACES_FILMIC} />
      <Film />
    </EffectComposer>
  );
}

function Focus({ reach }: { reach: number }): ReactNode {
  const camera = asPerspective(useThree((state) => state.camera));
  const effect = useMemo(() => new HomeFocus(camera, reach), [camera, reach]);
  return <OwnedEffect effect={effect} />;
}

function Glow(): ReactNode {
  const effect = useMemo(() => new WindowGlow(), []);
  return <OwnedEffect effect={effect} />;
}

function Film(): ReactNode {
  const effect = useMemo(() => new FilmColor(), []);
  return <OwnedEffect effect={effect} />;
}

function OwnedEffect({ effect }: { effect: Effect }): ReactNode {
  useEffect(() => () => effect.dispose(), [effect]);
  return <primitive object={effect} />;
}

function ignoreGlass(shadows: CornerShadows | null): void {
  if (shadows) {
    shadows.autoDetectTransparency = false;
    shadows.configuration.transparencyAware = false;
  }
}
