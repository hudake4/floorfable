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
import { RoomLight } from "./RoomLight.tsx";
import { RealSky } from "./sky/RealSky.tsx";
import type { Fade } from "./sky/sky.ts";
import { useRealSky } from "./sky/use-real-sky.ts";
import { MAT, SKY } from "./stage-colors.ts";
import { SunLamp } from "./SunLamp.tsx";

const ABOVE = beforeFilm(MAT);
const INSIDE = beforeFilm(SKY);
const OUT_OF_SIGHT: Fade = [1e6, 2e6];
const INDOOR_LIGHT = { color: "#ffffff", bounce: "#f1ede4", intensity: 2.3 };
const TABLE_LIGHT = { color: "#ffffff", bounce: "#b9c4ba", intensity: 2 };

type SunlightProps = {
  sun: SunSettings;
  plan: Plan;
  size: number;
  walking: boolean;
  entry: EntryRef;
  rise: RiseRef;
};
type LightingProps = Omit<SunlightProps, "sun"> & { sun: SunSettings | null };

export function Lighting({ sun, plan, size, walking, entry, rise }: LightingProps): ReactNode {
  return (
    <RoomLight>
      {sun ? (
        <Sunlight sun={sun} plan={plan} size={size} walking={walking} entry={entry} rise={rise} />
      ) : (
        <EvenLight walking={walking} entry={entry} />
      )}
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

function Sunlight({ sun, plan, size, walking, entry, rise }: SunlightProps): ReactNode {
  const position = sunAt(sun);
  const light = daylight(position.altitude);
  const view = useMemo(() => beforeFilm(light.view), [light.view]);
  const real = useRealSky(position.altitude);
  const outside = real.light?.light ?? light;
  const fade: Fade = [size * 6, size * 11];
  const shown = (): number => (walking ? real.arrival() * entry.current.progress : 0);

  return (
    <>
      <color attach="background" args={[view]} />
      <fog attach="fog" args={[view, ...(real.sky ? OUT_OF_SIGHT : fade)]} />
      {real.sky && real.light && (
        <RealSky
          sky={real.sky}
          light={real.light}
          position={position}
          facing={sun.facing}
          flat={view}
          fade={fade}
          shown={shown}
        />
      )}
      <Ambient light={outside.sky} from={light.sky} progress={real.arrival} corners={light.sky.intensity * 0.3} />
      <SunLamp
        plan={plan}
        size={size}
        direction={sunDirection(position, sun.facing)}
        light={outside.sun}
        from={light.sun}
        progress={real.arrival}
        rise={rise}
      />
    </>
  );
}
