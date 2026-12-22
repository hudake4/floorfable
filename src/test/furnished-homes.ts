import { CASES } from "../../scripts/eval/cases.ts";
import { distanceToBox, footprint } from "../lib/plan/box.ts";
import { buildPlan } from "../lib/plan/build.ts";
import type { Piece } from "../lib/plan/furniture/catalog.ts";
import { furnish } from "../lib/plan/furniture/furnish.ts";
import type { Plan } from "../lib/plan/model.ts";
import type { Point } from "../lib/plan/path.ts";
import type { RoomKind } from "../lib/plan/schema.ts";
import { surroundingsOf } from "../lib/plan/surroundings.ts";
import type { Surroundings } from "../lib/plan/surroundings.ts";
import { samplePlan } from "../lib/sample.ts";
import type { Corner } from "./homes.ts";
import { roomWithoutDoor, singleRoom } from "./turned-homes.ts";

export type FurnishedHome = { name: string; plan: Plan; pieces: Piece[]; surroundings: Surroundings };

const WITH_TALL_FURNITURE: RoomKind[] = ["bedroom", "bathroom"];
const OTHERS: RoomKind[] = ["living", "kitchen", "office", "dining", "laundry"];

export const EVAL_HOMES = [...CASES].map(([name, { plan }]) => furnishHome(name, buildPlan(plan)));
export const SAMPLE_HOME = furnishHome("the sample", buildPlan(samplePlan));
export const WARDROBE_BEDROOM = furnishHome("a bedroom without a door", roomWithoutDoor("bedroom", [4, 3.5]));

export function furnishHome(name: string, plan: Plan): FurnishedHome {
  const pieces = furnish(plan);
  return { name, plan, pieces, surroundings: surroundingsOf(plan, pieces) };
}

export function roomsWithTallFurniture(): FurnishedHome[] {
  return WITH_TALL_FURNITURE.flatMap((kind) =>
    grid(evenly(1.6, 0.2, 20), evenly(1.6, 0.3, 11)).map((size, index) => {
      const degrees = index % 2 === 0 ? 0 : 23;
      return furnishHome(`${kind}, ${size.join(" by ")} m, no door`, roomWithoutDoor(kind, size, degrees));
    }),
  );
}

export function smallHomes(): FurnishedHome[] {
  return OTHERS.flatMap((kind) =>
    grid(evenly(1.6, 0.6, 6), evenly(1.9, 0.8, 4)).flatMap((size) => [
      furnishHome(`${kind}, ${size.join(" by ")} m, no door`, roomWithoutDoor(kind, size, 45)),
      furnishHome(`${kind}, ${size.join(" by ")} m`, singleRoom(kind, size)),
    ]),
  );
}

function evenly(first: number, spacing: number, count: number): number[] {
  return Array.from({ length: count }, (_, index) => Math.round((first + index * spacing) * 10) / 10);
}

function grid(widths: number[], depths: number[]): Corner[] {
  return widths.flatMap((width) => depths.map((depth): Corner => [width, depth]));
}

export function gapToPiece({ x, y, z }: Point, piece: Piece): number {
  return Math.hypot(Math.max(y - piece.height, 0), distanceToBox({ x, z }, footprint(piece)));
}
