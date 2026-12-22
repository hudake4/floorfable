import { describe, expect, it } from "vitest";

import { flyIn, lookFrom, orbit } from "../../test/flights.ts";
import {
  EVAL_HOMES,
  gapToPiece,
  roomsWithTallFurniture,
  smallHomes,
  WARDROBE_BEDROOM,
} from "../../test/furnished-homes.ts";
import type { FurnishedHome } from "../../test/furnished-homes.ts";
import { cornersOf, footprint } from "./box.ts";
import { climbOverWalls } from "./climb.ts";
import type { FlightPose, Pose } from "./flight.ts";
import type { Piece } from "./furniture/catalog.ts";
import type { Point } from "./path.ts";
import { CAMERA_GAP, gapToBlocks, wallBlocks } from "./wall-gaps.ts";

type CloseCall = { home: string; from: Point; gap: number };

const STEPS = 800;
const ROUNDING = 0.01;
const LOW_STARTS = 24;
const JUST_BESIDE = 0.04;
const VIEWS = [0.001, 0.8, Math.PI / 2.1].flatMap((polar) => [0, 2, 4].map((azimuth) => orbit(12, polar, azimuth)));
const ONE_VIEW = VIEWS.slice(3, 4);

const scatter = (index: number, stride: number) => (index * stride) % 1;

const gapToWalls = ({ plan }: FurnishedHome) => {
  const blocks = wallBlocks(plan);
  return (point: Point) => gapToBlocks(point, blocks);
};

const lowStartsIn = ({ plan }: FurnishedHome): Pose[] =>
  Array.from({ length: LOW_STARTS }, (_, index) =>
    lookFrom({
      x: (scatter(index, 0.7549) - 0.5) * plan.width,
      y: 0.1 + scatter(index, 0.5698) * 2.6,
      z: (scatter(index, 0.4301) - 0.5) * plan.depth,
    }),
  );

const wedgedStartsIn = ({ pieces }: FurnishedHome): Pose[] =>
  pieces.flatMap((piece) => {
    const { width, depth } = piece;
    const around = footprint({ ...piece, width: width + JUST_BESIDE * 2, depth: depth + JUST_BESIDE * 2 });
    return cornersOf(around).flatMap((corner) => [0.3, 0.8, 1.4].map((y) => lookFrom({ ...corner, y })));
  });

function closestInTheAir(home: FurnishedHome, from: Pose): number {
  const toWalls = gapToWalls(home);
  const { poses } = flyIn(home.surroundings, from, STEPS);
  const flown = poses.filter(({ climbing }) => !climbing);
  return Math.min(
    ...flown.map((pose) => Math.min(toWalls(pose), ...home.pieces.map((piece) => gapToPiece(pose, piece)))),
  );
}

function findCloseCalls(homes: FurnishedHome[], startsIn: (home: FurnishedHome) => Pose[]): CloseCall[] {
  return homes
    .flatMap((home) => startsIn(home).map((from) => ({ home: home.name, from, gap: closestInTheAir(home, from) })))
    .filter(({ gap }) => gap < CAMERA_GAP - ROUNDING);
}

function findBadClimbs({ plan, pieces, surroundings }: FurnishedHome, starts: Pose[]): Pose[] {
  const walls = wallBlocks(plan);
  return starts.filter((from) => {
    const avoidable = pieces.filter((piece) => gapToPiece(from, piece) > 0);
    const gapAt = (point: Point) =>
      Math.min(gapToBlocks(point, walls), ...avoidable.map((piece) => gapToPiece(point, piece)));
    const allowed = Math.min(CAMERA_GAP, gapAt(from)) - ROUNDING;
    const climb = climbOverWalls(from, surroundings.blocks);
    return gapToBlocks(from, walls) > 0 && climb.some((point) => gapAt(point) < allowed);
  });
}

const comesBackInto = (piece: Piece, poses: FlightPose[]) => {
  const outside = poses.findIndex((pose) => gapToPiece(pose, piece) > 0);
  return poses.slice(outside).some((pose) => gapToPiece(pose, piece) === 0);
};

describe("flying into a furnished home", () => {
  it("comes down beside the wardrobe of a bedroom without a door, not through it", () => {
    const { pieces, surroundings } = WARDROBE_BEDROOM;
    const wardrobes = pieces.filter(({ type }) => type === "wardrobe");
    const flights = VIEWS.map((from) => flyIn(surroundings, from));
    const gaps = flights.flatMap(({ poses }) =>
      poses.flatMap((pose) => wardrobes.map((wardrobe) => gapToPiece(pose, wardrobe))),
    );

    expect(wardrobes).toHaveLength(1);
    expect(flights.every(({ arrival }) => arrival.door === null)).toBe(true);
    expect(Math.min(...gaps)).toBeGreaterThan(CAMERA_GAP - ROUNDING);
  });

  it.each(EVAL_HOMES)("stays clear of furniture and walls all the way into $name", (home) => {
    expect(findCloseCalls([home], () => VIEWS)).toStrictEqual([]);
  });

  it.each([
    { homes: "rooms with a wardrobe or shower", listHomes: roomsWithTallFurniture },
    { homes: "other small homes", listHomes: smallHomes },
  ])("stays clear of furniture and walls all the way into $homes", ({ listHomes }) => {
    const homes = listHomes();

    expect(homes.filter(({ pieces }) => pieces.length > 0).length).toBeGreaterThan(200);
    expect(findCloseCalls(homes, () => ONE_VIEW)).toStrictEqual([]);
  });

  it.each([...EVAL_HOMES, WARDROBE_BEDROOM])(
    "climbs out from among the furniture without touching any in $name",
    (home) => {
      expect(findCloseCalls([home], lowStartsIn)).toStrictEqual([]);
      expect(findBadClimbs(home, lowStartsIn(home))).toStrictEqual([]);
      expect(findBadClimbs(home, wedgedStartsIn(home))).toStrictEqual([]);
    },
  );

  it.each(WARDROBE_BEDROOM.pieces)(
    "leaves a $type it started inside without coming back or going through a wall",
    (piece) => {
      const from = lookFrom({ ...piece.at, y: piece.height / 2 });
      const { poses } = flyIn(WARDROBE_BEDROOM.surroundings, from);

      expect(comesBackInto(piece, poses)).toBe(false);
      expect(Math.min(...poses.map((pose) => gapToWalls(WARDROBE_BEDROOM)(pose)))).toBeGreaterThan(
        CAMERA_GAP - ROUNDING,
      );
    },
  );
});
