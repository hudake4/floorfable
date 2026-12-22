import { useRef } from "react";
import type { ReactNode, RefObject } from "react";

import type { Plan } from "../../lib/plan/model.ts";
import type { Units } from "../../lib/plan/units.ts";
import type { SunSettings } from "../../lib/sun.ts";
import { Effects } from "./effects/Effects.tsx";
import type { EntryRef } from "./entry.ts";
import { Furniture } from "./Furniture.tsx";
import { Ground } from "./Ground.tsx";
import { HomeModel } from "./HomeModel.tsx";
import { Lighting } from "./Lighting.tsx";
import { MotionWatch } from "./MotionWatch.tsx";
import { Overview } from "./Overview.tsx";
import { RedrawAfterLoss } from "./RedrawAfterLoss.tsx";
import { notRisen } from "./rise.ts";
import { RiseClock } from "./RiseClock.tsx";
import type { Direction } from "./seen-from.ts";
import type { FurnitureState } from "./use-furniture.ts";
import type { HeldActions } from "./walk-actions.ts";
import { Walker } from "./Walker.tsx";

type SceneProps = {
  plan: Plan;
  size: number;
  walking: boolean;
  units: Units;
  sun: SunSettings | null;
  furniture: FurnitureState;
  held: HeldActions;
  entry: EntryRef;
  labels: RefObject<HTMLDivElement | null>;
  seenFrom: Direction;
  onLeaveWalk: () => void;
};

export function Scene(props: SceneProps): ReactNode {
  const { plan, size, walking, units, sun, furniture, held, entry, labels, seenFrom, onLeaveWalk } = props;
  const rise = useRef(notRisen());
  const motion = useRef({ isMoving: false });
  return (
    <>
      <RiseClock plan={plan} rise={rise} walking={walking} />
      <Lighting sun={sun} plan={plan} size={size} walking={walking} entry={entry} rise={rise} />
      <Ground plan={plan} size={size} units={units} arrowFacing={sun && !walking ? sun.facing : null} />
      <HomeModel plan={plan} walking={walking} entry={entry} rise={rise} motion={motion} />
      {furniture.models && <Furniture pieces={furniture.pieces} models={furniture.models} rise={rise} />}
      {walking ? (
        <Walker plan={plan} furniture={furniture} held={held} entry={entry} onLeave={onLeaveWalk} />
      ) : (
        <Overview plan={plan} size={size} labels={labels} rise={rise} seenFrom={seenFrom} />
      )}
      <MotionWatch motion={motion} rise={rise} />
      <Effects
        motion={motion}
        rise={rise}
        walking={walking}
        reach={Math.hypot(plan.width, plan.depth) / 2 + size * 0.15}
      />
      <RedrawAfterLoss />
    </>
  );
}
