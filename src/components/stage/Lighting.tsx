import { useFrame } from "@react-three/fiber";
import { useMemo, useRef } from "react";
import type { ReactNode } from "react";
import type { Color } from "three";

import { daylight } from "../../lib/daylight.ts";
import type { Plan } from "../../lib/plan/model.ts";
import { sunAt, sunDirection } from "../../lib/sun.ts";
import type { SunSettings } from "../../lib/sun.ts";
import { Ambient } from "./Ambient.tsx";
import { beforeFilm } from "./effects/before-film.ts";
import type { EntryRef } from "./entry.ts";
import type { RiseRef } from "./rise.ts";
import { Roof } from "./Roof.tsx";
import { RoomLight } from "./RoomLight.tsx";
import { MAT, SKY } from "./stage-colors.ts";
import { useSunShadows } from "./use-sun-shadows.ts";

const ABOVE = beforeFilm(MAT);
const INSIDE = beforeFilm(SKY);
const SHADOW_PIXELS = 4096;
const SHADOW_MARGIN = 2;
const INDOOR_LIGHT = { color: "#ffffff", bounce: "#f1ede4", intensity: 2.3 };
const TABLE_LIGHT = { color: "#ffffff", bounce: "#b9c4ba", intensity: 2 };

type SunlightProps = { sun: SunSettings; plan: Plan; size: number; rise: RiseRef };
type LightingProps = {
  sun: SunSettings | null;
  plan: Plan;
  size: number;
  walking: boolean;
  entry: EntryRef;
  rise: RiseRef;
};

export function Lighting({ sun, plan, size, walking, entry, rise }: LightingProps): ReactNode {
  return (
    <RoomLight>
      {sun ? <Sunlight sun={sun} plan={plan} size={size} rise={rise} /> : <EvenLight walking={walking} entry={entry} />}
    </RoomLight>
  );
}

function EvenLight({ walking, entry }: { walking: boolean; entry: EntryRef }): ReactNode {
  const view = useRef<Color>(null);
  const progress = (): number => (walking ? entry.current.progress : 0);
  useFrame(() => {
    view.current?.lerpColors(ABOVE, INSIDE, progress());
  });
  return (
    <>
      <color ref={view} attach="background" args={[ABOVE]} />
      <Ambient light={INDOOR_LIGHT} from={TABLE_LIGHT} progress={progress} corners={0.8} />
    </>
  );
}

function Sunlight({ sun, plan, size, rise }: SunlightProps): ReactNode {
  const position = sunAt(sun);
  const [x, y, z] = sunDirection(position, sun.facing);
  const light = daylight(position.altitude);
  const view = useMemo(() => beforeFilm(light.view), [light.view]);
  const reach = Math.hypot(plan.width, plan.depth) / 2 + SHADOW_MARGIN;
  const away = reach * 2;
  const far = away + size * 12;
  const texel = (reach * 2) / SHADOW_PIXELS;
  const { lamp, roof } = useSunShadows(rise);

  return (
    <>
      <color attach="background" args={[view]} />
      <fog attach="fog" args={[view, size * 6, size * 11]} />
      <Ambient light={light.sky} corners={light.sky.intensity * 0.3} />
      <directionalLight
        ref={lamp}
        castShadow
        shadow-autoUpdate={false}
        position={[x * away, y * away, z * away]}
        color={light.sun.color}
        intensity={light.sun.intensity}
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
