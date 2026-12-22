import { useFrame } from "@react-three/fiber";
import { useLayoutEffect } from "react";
import type { ReactNode } from "react";
import type { Color } from "three";

import type { SunPosition } from "../../../lib/sun.ts";
import type { SkyLight } from "./sky-light.ts";
import type { Fade, Sky } from "./sky.ts";

const JUST_ABOVE_THE_LINES = -0.02;

type RealSkyProps = {
  sky: Sky;
  light: SkyLight;
  position: SunPosition;
  facing: number;
  flat: Color;
  fade: Fade;
  shown: () => number;
};

export function RealSky({ sky, light, position, facing, flat, fade, shown }: RealSkyProps): ReactNode {
  useLayoutEffect(() => {
    sky.setSun(position, facing, light);
    sky.setFlat(flat, fade);
  });
  useFrame(() => sky.setShown(shown()));
  const outOfSight = fade[1] * 4;
  return (
    <>
      <primitive object={sky.dome} />
      <primitive object={sky.haze} position-y={JUST_ABOVE_THE_LINES} scale={[outOfSight, 1, outOfSight]} />
    </>
  );
}
