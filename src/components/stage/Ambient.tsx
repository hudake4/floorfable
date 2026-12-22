import { useFrame, useThree } from "@react-three/fiber";
import { useContext, useMemo, useRef } from "react";
import type { ReactNode } from "react";
import { Color, MathUtils } from "three";
import type { HemisphereLight } from "three";

import type { Daylight } from "../../lib/daylight.ts";
import { splitAmbient } from "./room-light.ts";
import { HasRoomPicture } from "./room-picture.ts";

type Sky = Daylight["sky"];
type AmbientProps = { light: Sky; corners: number; from?: Sky; progress?: () => number };

const alreadyThere = (): number => 1;

export function Ambient({ light, corners, from = light, progress = alreadyThere }: AmbientProps): ReactNode {
  const scene = useThree((state) => state.scene);
  const hasPicture = useContext(HasRoomPicture);
  const first = splitAmbient(from, hasPicture);
  const last = splitAmbient(light, hasPicture);
  const even = useRef<HemisphereLight>(null);
  const goal = useMemo(() => new Color(), []);
  useFrame(() => {
    const share = progress();
    scene.environmentIntensity = MathUtils.lerp(first.room, last.room, share);
    if (even.current) {
      even.current.intensity = MathUtils.lerp(first.sky, last.sky, share);
      even.current.color.set(from.color).lerp(goal.set(light.color), share);
      even.current.groundColor.set(from.bounce).lerp(goal.set(light.bounce), share);
    }
  });
  return (
    <>
      <hemisphereLight ref={even} />
      <directionalLight position={[1, 1.6, 0.4]} color={light.color} intensity={corners} />
      <directionalLight position={[-0.3, 0.6, -1]} color={light.color} intensity={corners / 2} />
    </>
  );
}
