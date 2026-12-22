import { invalidate, useFrame, useThree } from "@react-three/fiber";
import { useMemo, useRef } from "react";
import type { ReactNode } from "react";

import { planArrival } from "../../lib/plan/entrance.ts";
import type { Spot } from "../../lib/plan/geometry.ts";
import type { Plan } from "../../lib/plan/model.ts";
import { surroundingsOf } from "../../lib/plan/surroundings.ts";
import { EYE_HEIGHT, forward, step } from "../../lib/plan/walk.ts";
import type { EntryRef } from "./entry.ts";
import { useDragToLook } from "./use-drag-to-look.ts";
import type { Look } from "./use-drag-to-look.ts";
import { useFlight } from "./use-flight.ts";
import type { FurnitureState } from "./use-furniture.ts";
import { useSolidFurniture } from "./use-solid-furniture.ts";
import { useWalkKeys } from "./use-walk-keys.ts";
import type { HeldActions, WalkAction } from "./walk-actions.ts";

type WalkerProps = {
  plan: Plan;
  furniture: FurnitureState;
  held: HeldActions;
  entry: EntryRef;
  onLeave: () => void;
};

const WALK_SPEED = 2.2;
const TURN_SPEED = 1.8;
const LONGEST_FRAME = 0.1;
const ORDINARY_FRAME = 1 / 60;
const BEFORE_OTHERS = -1;

export function Walker({ plan, furniture, held, entry, onLeave }: WalkerProps): ReactNode {
  const { camera, gl } = useThree();
  const surroundings = useMemo(() => surroundingsOf(plan, furniture.pieces), [plan, furniture.pieces]);
  const start = useMemo(() => planArrival(surroundings), [surroundings]);
  const fly = useFlight(surroundings.blocks, start, entry);
  const at = useRef<Spot>(start.at);
  const look = useRef<Look>({ heading: start.heading, pitch: 0 });
  const isMoving = useRef(false);
  const barriers = useSolidFurniture(plan, furniture, at);

  useWalkKeys(held, entry, onLeave);
  useDragToLook(gl.domElement, look, entry);

  useFrame((_, delta) => {
    if (fly(delta)) {
      return;
    }
    const seconds = isMoving.current ? Math.min(delta, LONGEST_FRAME) : ORDINARY_FRAME;
    isMoving.current = held.current.size > 0;
    if (isMoving.current) {
      invalidate();
    }
    look.current.heading += balance(held, "turn-left", "turn-right") * TURN_SPEED * seconds;
    const move = findMove(held, look.current.heading, WALK_SPEED * seconds);
    if (move) {
      at.current = step(at.current, move, barriers);
    }
    camera.position.set(at.current.x, EYE_HEIGHT, at.current.z);
    camera.rotation.set(look.current.pitch, look.current.heading, 0, "YXZ");
  }, BEFORE_OTHERS);

  return null;
}

function findMove(held: HeldActions, heading: number, reach: number): Spot | null {
  const ahead = balance(held, "forward", "back");
  const aside = balance(held, "right", "left");
  if (ahead === 0 && aside === 0) {
    return null;
  }
  const facing = forward(heading);
  const pace = reach / Math.hypot(ahead, aside);
  return {
    x: (facing.x * ahead - facing.z * aside) * pace,
    z: (facing.z * ahead + facing.x * aside) * pace,
  };
}

function balance(held: HeldActions, positive: WalkAction, negative: WalkAction): number {
  return Number(held.current.has(positive)) - Number(held.current.has(negative));
}
