import { clamp, distance } from "./geometry.ts";
import type { Spot } from "./geometry.ts";
import type { Opening, Wall } from "./model.ts";

export type WallPiece = { material: "wall" | "glass"; from: number; to: number; bottom: number; top: number };

export const WALL_HEIGHT = 2.5;
export const GLASS_THICKNESS = 0.02;
const DOOR_TOP = 2.05;
const WINDOW_SILL = 0.9;

export function wallPieces(wall: Wall): WallPiece[] {
  const pieces: WallPiece[] = [];
  let reached = -wall.extendStart;
  for (const opening of wall.openings) {
    if (opening.from > reached) {
      pieces.push({ material: "wall", from: reached, to: opening.from, bottom: 0, top: WALL_HEIGHT });
    }
    pieces.push(...piecesAround(opening));
    reached = opening.to;
  }
  const end = wall.length + wall.extendEnd;
  if (end > reached) {
    pieces.push({ material: "wall", from: reached, to: end, bottom: 0, top: WALL_HEIGHT });
  }
  return pieces;
}

function piecesAround({ kind, from, to }: Opening): WallPiece[] {
  const lintel: WallPiece = { material: "wall", from, to, bottom: DOOR_TOP, top: WALL_HEIGHT };
  if (kind !== "window") {
    return [lintel];
  }
  return [
    { material: "wall", from, to, bottom: 0, top: WINDOW_SILL },
    { material: "glass", from, to, bottom: WINDOW_SILL, top: DOOR_TOP },
    lintel,
  ];
}

export function pointOnWall(wall: Wall, along: number): Spot {
  const share = along / wall.length;
  return {
    x: wall.start.x + (wall.end.x - wall.start.x) * share,
    z: wall.start.z + (wall.end.z - wall.start.z) * share,
  };
}

export function distanceAlongWall(spot: Spot, wall: Wall): number {
  return (
    ((spot.x - wall.start.x) * (wall.end.x - wall.start.x) + (spot.z - wall.start.z) * (wall.end.z - wall.start.z)) /
    wall.length
  );
}

export function distanceToWall(spot: Spot, wall: Wall): number {
  return distance(spot, pointOnWall(wall, clamp(distanceAlongWall(spot, wall), 0, wall.length)));
}
