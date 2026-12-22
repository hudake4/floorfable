import { facing, footprint } from "../box.ts";
import type { Box } from "../box.ts";
import type { FurnitureType, Piece } from "./catalog.ts";

type Needs = { front: number; side?: number };

const NEEDS = new Map<FurnitureType, Needs>([
  ["television", { front: 0.6 }],
  ["bookcase", { front: 0.5 }],
  ["sideboard", { front: 0.5 }],
  ["wardrobe", { front: 0.6 }],
  ["desk", { front: 0.25 }],
  ["fridge", { front: 0.7 }],
  ["counter", { front: 0.7 }],
  ["drawers", { front: 0.7 }],
  ["sink", { front: 0.7, side: -0.05 }],
  ["stove", { front: 0.7, side: -0.05 }],
  ["bathtub", { front: 0.4 }],
  ["shower", { front: 0.5 }],
  ["toilet", { front: 0.45, side: 0.12 }],
  ["washbasin", { front: 0.45, side: 0.08 }],
  ["washer", { front: 0.6 }],
  ["dryer", { front: 0.6 }],
]);
const MEET_IN_CORNERS = new Set<FurnitureType>(["counter", "drawers"]);

export function spaceToUse(piece: Piece): Box | null {
  const needs = NEEDS.get(piece.type);
  if (!needs) {
    return null;
  }
  const { front, side = 0 } = needs;
  const depth = piece.depth / 2 + front;
  const look = facing(piece.angle);
  const at = { x: piece.at.x + (look.x * depth) / 2, z: piece.at.z + (look.z * depth) / 2 };
  return { ...footprint(piece), at, width: piece.width + side * 2, depth };
}

export function mayShareSpace(first: Piece, second: Piece): boolean {
  return MEET_IN_CORNERS.has(first.type) && MEET_IN_CORNERS.has(second.type);
}
