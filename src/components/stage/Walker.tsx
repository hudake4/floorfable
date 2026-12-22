import { invalidate, useFrame, useThree } from "@react-three/fiber";
import { useMemo, useRef } from "react";
import type { ReactNode } from "react";

import { planArrival } from "../../lib/plan/entrance.ts";
import type { Spot } from "../../lib/plan/geometry.ts";
import type { Plan } from "../../lib/plan/model.ts";
import { surroundingsOf } from "../../lib/plan/surroundings.ts";
import { EYE_HEIGHT, step } from "../../lib/plan/walk.ts";
import type { EntryRef } from "./entry.ts";
import type { Look } from "./look.ts";
import { useDragToLook } from "./use-drag-to-look.ts";
import { useFlight } from "./use-flight.ts";
import type { FurnitureState } from "./use-furniture.ts";
import { useMouseLook } from "./use-mouse-look.ts";
import { useSolidFurniture } from "./use-solid-furniture.ts";
import { useStride } from "./use-stride.ts";
import { useWalkKeys } from "./use-walk-keys.ts";
import type { HeldActions } from "./walk-actions.ts";

type WalkerProps = {
  plan: Plan;
  furniture: FurnitureState;
  held: HeldActions;
  entry: EntryRef;
  onLeave: () => void;
};

const BEFORE_OTHERS = -1;

export function Walker({ plan, furniture, held, entry, onLeave }: WalkerProps): ReactNode {
  const camera = useThree((state) => state.camera);
  const canvas = useThree((state) => state.gl.domElement);
  const surroundings = useMemo(() => surroundingsOf(plan, furniture.pieces), [plan, furniture.pieces]);
  const start = useMemo(() => planArrival(surroundings), [surroundings]);
  const fly = useFlight(surroundings.blocks, start, entry);
  const at = useRef<Spot>(start.at);
  const look = useRef<Look>({ heading: start.heading, pitch: 0 });
  const takeStride = useStride(held);
  const barriers = useSolidFurniture(plan, furniture, at);

  useWalkKeys(held, entry, onLeave);
  useDragToLook(canvas, look, entry);
  useMouseLook(canvas, look);

  useFrame((_, delta) => {
    if (fly(delta)) {
      return;
    }
    const { move, turn, isMoving } = takeStride(look.current.heading, delta);
    if (isMoving) {
      invalidate();
    }
    look.current.heading += turn;
    if (move.x !== 0 || move.z !== 0) {
      at.current = step(at.current, move, barriers);
    }
    camera.position.set(at.current.x, EYE_HEIGHT, at.current.z);
    camera.rotation.set(look.current.pitch, look.current.heading, 0, "YXZ");
  }, BEFORE_OTHERS);

  return null;
}
