import { distanceToBox, wallBox } from "../box.ts";
import type { Box } from "../box.ts";
import type { Plan, Wall } from "../model.ts";
import { pointOnWall } from "../walls.ts";
import { NARROWEST_WAY } from "./ground.ts";

type StandingWall = { wall: Wall; box: Box };
type WallEnd = { tip: number; extension: number; outward: -1 | 1 };

const WIDEST_GAP = 1.5;
const GAP_STEP = 0.02;
const JOINED = 0.001;
const IN_LINE = 0.95;

export function waysThrough({ walls }: Plan): Box[] {
  const marked = walls.flatMap((wall) =>
    wall.openings.filter(({ kind }) => kind !== "window").map((opening) => wallBox(wall, opening)),
  );
  const standing = walls.map((wall) => ({ wall, box: wallBox(wall) }));
  const gaps = standing.flatMap((one) =>
    endsOf(one.wall)
      .map((end) => findGap(one, end, standing))
      .filter((gap) => gap !== null),
  );
  return [...marked, ...gaps];
}

function endsOf({ length, extendStart, extendEnd }: Wall): WallEnd[] {
  return [
    { tip: -extendStart, extension: extendStart, outward: -1 },
    { tip: length + extendEnd, extension: extendEnd, outward: 1 },
  ];
}

function findGap(one: StandingWall, { tip, extension, outward }: WallEnd, standing: StandingWall[]): Box | null {
  const others = standing.filter((other) => other !== one).map(({ box }) => box);
  const isJoined = (box: Box): boolean => distanceToBox(pointOnWall(one.wall, tip), box) < JOINED;
  const isAtCorner = others.some((box) => isJoined(box));
  if (isAtCorner && extension === 0) {
    return null;
  }
  const apart = others.filter((box) => !isJoined(box));
  for (let gap = 0; gap < WIDEST_GAP; gap += GAP_STEP) {
    const end = tip + outward * gap;
    const met = apart.filter((box) => distanceToBox(pointOnWall(one.wall, end), box) === 0);
    if (met.length > 0) {
      const carriesOn = !isAtCorner || met.some((box) => isInLine(box, one.box));
      const isWideEnough = gap >= NARROWEST_WAY;
      return carriesOn && isWideEnough ? wallBox(one.wall, { from: Math.min(tip, end), to: Math.max(tip, end) }) : null;
    }
  }
  return null;
}

function isInLine(first: Box, second: Box): boolean {
  return Math.abs(first.along.x * second.along.x + first.along.z * second.along.z) > IN_LINE;
}
