import { facing, footprint } from "../box.ts";
import type { Box } from "../box.ts";
import type { Spot } from "../geometry.ts";
import { away } from "../path.ts";
import { FURNITURE } from "./catalog.ts";
import type { FurnitureType, Piece } from "./catalog.ts";
import type { WallFace } from "./wall-faces.ts";

export type Side = -1 | 1;

export const SIDES: Side[] = [-1, 1];
export const FINGER_WIDTH = 0.02;

export function pose(type: FurnitureType, at: Spot, angle: number): Piece {
  return { type, at, angle, ...FURNITURE[type] };
}

export function against({ origin, along, inward }: WallFace, reach: number, type: FurnitureType): Piece {
  const out = FINGER_WIDTH + FURNITURE[type].depth / 2;
  return pose(type, away(away(origin, along, reach), inward, out), Math.atan2(inward.x, inward.z));
}

export function nextTo(piece: Piece, type: FurnitureType, side: Side, gap = FINGER_WIDTH): Piece {
  const { along } = footprint(piece);
  const out = side * (piece.width / 2 + gap + FURNITURE[type].width / 2);
  const back = (piece.depth - FURNITURE[type].depth) / 2;
  return pose(type, away(away(piece.at, along, out), facing(piece.angle), -back), piece.angle);
}

export function inFrontOf(piece: Piece, type: FurnitureType, gap: number): Piece {
  const out = piece.depth / 2 + gap + FURNITURE[type].depth / 2;
  return pose(type, away(piece.at, facing(piece.angle), out), piece.angle);
}

export function stripBeside(piece: Piece, side: Side, width: number): Box {
  const box = footprint(piece);
  const out = side * (piece.width / 2 + width / 2 + 0.01);
  return { ...box, at: away(piece.at, box.along, out), width };
}

export function facesOpeningView(piece: Piece): number {
  return facing(piece.angle).z;
}
