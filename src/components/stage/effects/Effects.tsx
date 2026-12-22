import { useThree } from "@react-three/fiber";
import { EffectComposer, N8AO, ToneMapping } from "@react-three/postprocessing";
import { ToneMappingMode } from "postprocessing";
import type { Effect, EffectComposer as Composer } from "postprocessing";
import { memo, useEffect, useMemo } from "react";
import type { ReactNode } from "react";

import { useQuality } from "../../quality/use-quality.ts";
import { asPerspective } from "../perspective.ts";
import { FilmColor } from "./film-color.ts";
import { FrameWatch } from "./FrameWatch.tsx";
import { HomeFocus } from "./home-focus.ts";
import { WindowGlow } from "./window-glow.ts";

type EffectsProps = { walking: boolean; reach: number };
type CornerShadows = { autoDetectTransparency: boolean; configuration: { transparencyAware: boolean } };

export const Effects = memo<EffectsProps>(EffectsView);

function EffectsView({ walking, reach }: EffectsProps): ReactNode {
  const isHigh = useQuality() === "high";
  return (
    <>
      <EffectComposer ref={smoothFirstBufferOnly} multisampling={4}>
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
        {isHigh && !walking && <Focus reach={reach} />}
        {isHigh && <Glow />}
        <ToneMapping mode={ToneMappingMode.ACES_FILMIC} />
        <Film />
      </EffectComposer>
      <FrameWatch />
    </>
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

function smoothFirstBufferOnly(composer: Composer | null): void {
  if (composer) {
    composer.outputBuffer.samples = 0;
  }
}

function ignoreGlass(shadows: CornerShadows | null): void {
  if (shadows) {
    shadows.autoDetectTransparency = false;
    shadows.configuration.transparencyAware = false;
  }
}
