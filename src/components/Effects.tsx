"use client";

import { useFrame, useThree } from "@react-three/fiber";
import { EffectComposer, N8AO, ToneMapping } from "@react-three/postprocessing";
import { ToneMappingMode, type Effect, type EffectComposer as Composer, type Pass } from "postprocessing";
import { memo, useEffect, useMemo, useRef } from "react";
import type { PerspectiveCamera } from "three";
import { FilmColor, HomeFocus, WindowGlow } from "../lib/effects.ts";
import { FRAMES_TO_JUDGE, isTooSlow } from "../lib/quality.ts";
import { lowerQuality, mayLowerQuality, useQuality } from "../lib/use-quality.ts";

/**
 * Everything done to the picture after the home is drawn. This also takes over the film curve and smooth
 * edges from the renderer. `reach` is how far the home stretches from its middle, in metres.
 */
export const Effects = memo(function Effects({ walking, reach }: { walking: boolean; reach: number }) {
  const high = useQuality() === "high";
  return (
    <>
      <EffectComposer ref={smoothOnce} multisampling={4}>
        <N8AO
          ref={ignoreGlass}
          aoRadius={0.7}
          distanceFalloff={0.5}
          intensity={1.9}
          aoSamples={high ? 32 : 16}
          denoiseSamples={8}
          denoiseRadius={12}
          halfRes
        />
        {/* Only from above: while walking it would blur the very things people want to see. */}
        <>{high && !walking && <Focus reach={reach} />}</>
        <>{high && <Glow />}</>
        <ToneMapping mode={ToneMappingMode.ACES_FILMIC} />
        <Film />
      </EffectComposer>
      <FrameWatch />
    </>
  );
});

/**
 * The home is always drawn into the first of the two buffers, and only that needs smooth edges. The second
 * just passes finished pictures along, so smoothing it too would waste about a sixth of every frame.
 */
function smoothOnce(composer: Composer | null) {
  if (composer) composer.outputBuffer.samples = 0;
}

/** The glass writes no depth, so there's nothing to correct for. Correcting anyway would draw the scene twice more. */
function ignoreGlass(pass: Pass | null) {
  if (!pass) return;
  const shadows = pass as Pass & { autoDetectTransparency: boolean; configuration: { transparencyAware: boolean } };
  shadows.autoDetectTransparency = false;
  shadows.configuration.transparencyAware = false;
}

function useEffectObject<T extends Effect>(make: () => T, needs: unknown[]): T {
  const effect = useMemo(make, needs);
  useEffect(() => () => effect.dispose(), [effect]);
  return effect;
}

const Glow = () => <primitive object={useEffectObject(() => new WindowGlow(), [])} />;
const Film = () => <primitive object={useEffectObject(() => new FilmColor(), [])} />;

function Focus({ reach }: { reach: number }) {
  const camera = useThree((state) => state.camera) as PerspectiveCamera;
  return <primitive object={useEffectObject(() => new HomeFocus(camera, reach), [camera, reach])} />;
}

/**
 * Lowers the quality if frames are slow. A gap between frames usually means nothing moved, so this only
 * times a frame that came right after another. It never asks for a frame itself.
 */
function FrameWatch() {
  const times = useRef<number[]>([]);
  const last = useRef(0);
  /** Set for two screen refreshes after a frame. If nothing is drawn by then, the view has gone quiet. */
  const waiting = useRef(0);

  useEffect(() => () => cancelAnimationFrame(waiting.current), []);

  useFrame(() => {
    if (!mayLowerQuality()) return;
    const now = performance.now();
    if (waiting.current) times.current = [...times.current, now - last.current].slice(-FRAMES_TO_JUDGE);
    last.current = now;
    cancelAnimationFrame(waiting.current);
    waiting.current = requestAnimationFrame(() => {
      waiting.current = requestAnimationFrame(() => {
        waiting.current = 0;
      });
    });
    if (isTooSlow(times.current)) lowerQuality();
  });
  return null;
}
