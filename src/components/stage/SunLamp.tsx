import { useFrame } from "@react-three/fiber";
import { useMemo } from "react";
import type { ReactNode } from "react";
import { Color } from "three";

import type { Daylight } from "../../lib/daylight.ts";
import type { Plan } from "../../lib/plan/model.ts";
import type { Direction } from "../../lib/sun.ts";
import type { RiseRef } from "./rise.ts";
import { Roof } from "./Roof.tsx";
import { useSunShadows } from "./use-sun-shadows.ts";

const SHADOW_PIXELS = 4096;
const SHADOW_MARGIN = 2;

type SunLampProps = {
  plan: Plan;
  size: number;
  direction: Direction;
  light: Daylight["sun"];
  from: Daylight["sun"];
  progress: () => number;
  rise: RiseRef;
};

export function SunLamp({ plan, size, direction, light, from, progress, rise }: SunLampProps): ReactNode {
  const [x, y, z] = direction;
  const reach = Math.hypot(plan.width, plan.depth) / 2 + SHADOW_MARGIN;
  const away = reach * 2;
  const far = away + size * 12;
  const texel = (reach * 2) / SHADOW_PIXELS;
  const { lamp, roof } = useSunShadows(rise);
  const goal = useMemo(() => new Color(), []);

  useFrame(() => {
    lamp.current?.color.set(from.color).lerp(goal.set(light.color), progress());
  });

  return (
    <>
      <directionalLight
        ref={lamp}
        castShadow
        shadow-autoUpdate={false}
        position={[x * away, y * away, z * away]}
        intensity={light.intensity}
        shadow-mapSize={[SHADOW_PIXELS, SHADOW_PIXELS]}
        shadow-bias={-0.01 / far}
        shadow-normalBias={texel * 1.5}
        shadow-camera-left={-reach}
        shadow-camera-right={reach}
        shadow-camera-top={reach}
        shadow-camera-bottom={-reach}
        shadow-camera-near={0.1}
        shadow-camera-far={far}
      />
      <group ref={roof}>
        <Roof plan={plan} />
      </group>
    </>
  );
}
