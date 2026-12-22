"use client";

import { Canvas } from "@react-three/fiber";
import { useRef } from "react";
import type { ReactNode } from "react";

import type { Plan } from "../../lib/plan/model.ts";
import type { Units } from "../../lib/plan/units.ts";
import type { SunSettings } from "../../lib/sun.ts";
import { onTheGround } from "./entry.ts";
import { RoomLabels } from "./RoomLabels.tsx";
import { Scene } from "./Scene.tsx";
import { FROM_ABOVE } from "./seen-from.ts";
import type { Direction } from "./seen-from.ts";
import { TouchPad } from "./TouchPad.tsx";
import { useFurniture } from "./use-furniture.ts";
import type { ViewMode } from "./view-mode.ts";
import type { WalkAction } from "./walk-actions.ts";

type StageProps = {
  plan: Plan;
  mode: ViewMode;
  units: Units;
  sun: SunSettings | null;
  furnished: boolean;
  seenFrom?: Direction;
  onLeaveWalk?: () => void;
};

const SMALLEST_STAGE = 4;

export function Stage(props: StageProps): ReactNode {
  const { plan, mode, units, sun, furnished, seenFrom = FROM_ABOVE, onLeaveWalk } = props;
  const size = Math.max(plan.width, plan.depth, SMALLEST_STAGE);
  const walking = mode === "walk";
  const held = useRef(new Set<WalkAction>());
  const labels = useRef<HTMLDivElement>(null);
  const entry = useRef(onTheGround());
  const furniture = useFurniture(plan, furnished);

  return (
    <>
      <Canvas
        flat
        gl={{ antialias: false }}
        shadows="percentage"
        dpr={[1, 2]}
        frameloop="demand"
        camera={{ fov: 40, near: 0.05, far: size * 12 }}
      >
        <Scene
          plan={plan}
          size={size}
          walking={walking}
          units={units}
          sun={sun}
          furniture={furniture}
          held={held}
          entry={entry}
          labels={labels}
          seenFrom={seenFrom}
          onLeaveWalk={() => onLeaveWalk?.()}
        />
      </Canvas>
      {walking ? <TouchPad held={held} entry={entry} /> : <RoomLabels ref={labels} rooms={plan.rooms} units={units} />}
    </>
  );
}
