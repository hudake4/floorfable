import { useRef } from "react";

import { glide } from "../../lib/glide.ts";
import type { Spot } from "../../lib/plan/geometry.ts";
import { forward } from "../../lib/plan/walk.ts";
import type { HeldActions, WalkAction } from "./walk-actions.ts";

type Stride = { move: Spot; turn: number; isMoving: boolean };
type TakeStride = (heading: number, delta: number) => Stride;

const WALK_SPEED = 2.2;
const RUN_SPEED = 4.4;
const TURN_SPEED = 1.8;
const LONGEST_FRAME = 0.1;
const ORDINARY_FRAME = 1 / 60;
const STANDING = { x: 0, z: 0, turn: 0 };

export function useStride(held: HeldActions): TakeStride {
  const speed = useRef(STANDING);
  const isMoving = useRef(false);

  return (heading, delta) => {
    const seconds = isMoving.current ? Math.min(delta, LONGEST_FRAME) : ORDINARY_FRAME;
    const wanted = findPace(held, heading);
    const x = glide(speed.current.x, wanted.x, seconds);
    const z = glide(speed.current.z, wanted.z, seconds);
    const turn = glide(speed.current.turn, balance(held, "turn-left", "turn-right") * TURN_SPEED, seconds);
    speed.current = { x: x.speed, z: z.speed, turn: turn.speed };
    isMoving.current = x.speed !== 0 || z.speed !== 0 || turn.speed !== 0;
    return { move: { x: x.moved, z: z.moved }, turn: turn.moved, isMoving: isMoving.current };
  };
}

function findPace(held: HeldActions, heading: number): Spot {
  const ahead = balance(held, "forward", "back");
  const aside = balance(held, "right", "left");
  if (ahead === 0 && aside === 0) {
    return { x: 0, z: 0 };
  }
  const facing = forward(heading);
  const pace = (held.current.has("run") ? RUN_SPEED : WALK_SPEED) / Math.hypot(ahead, aside);
  return {
    x: (facing.x * ahead - facing.z * aside) * pace,
    z: (facing.z * ahead + facing.x * aside) * pace,
  };
}

function balance(held: HeldActions, positive: WalkAction, negative: WalkAction): number {
  return Number(held.current.has(positive)) - Number(held.current.has(negative));
}
