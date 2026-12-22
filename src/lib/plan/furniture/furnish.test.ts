import { describe, expect, it } from "vitest";

import { EVAL_HOMES, SAMPLE_HOME } from "../../../test/furnished-homes.ts";
import { findFaults } from "../../../test/furniture-faults.ts";
import { around, rect } from "../../../test/homes.ts";
import { drawHome, roomInAnL, singleRoom } from "../../../test/turned-homes.ts";
import { lostRooms } from "../../../test/walk-about.ts";
import { itemAt } from "../../item-at.ts";
import { facing } from "../box.ts";
import { distance, isInside } from "../geometry.ts";
import type { Spot } from "../geometry.ts";
import type { Plan, Wall } from "../model.ts";
import { away } from "../path.ts";
import type { RoomKind } from "../schema.ts";
import type { FurnitureType, Piece } from "./catalog.ts";
import { furnish } from "./furnish.ts";

const FURNISHED: RoomKind[] = ["living", "dining", "kitchen", "bedroom", "bathroom", "laundry", "office"];
const LEFT_EMPTY: RoomKind[] = ["hallway", "closet", "garage", "outdoor", "other"];
const AGAINST_WALLS = new Set<FurnitureType>([
  "sofa",
  "television",
  "double-bed",
  "wardrobe",
  "bookcase",
  "fridge",
  "counter",
  "sink",
  "stove",
]);

const typesIn = ({ rooms }: Plan, pieces: Piece[], name: string) => {
  const room = rooms.find((candidate) => candidate.name === name);
  return pieces.filter(({ at }) => room !== undefined && isInside(at, room.corners)).map(({ type }) => type);
};

const problemsWith = (plan: Plan, pieces: Piece[]) => ({
  faults: findFaults(plan, pieces),
  lost: lostRooms(plan, pieces),
});
const NO_PROBLEMS = { faults: [], lost: [] };

const isInWall = (spot: Spot, { start, end, length, thickness }: Wall) => {
  const x = spot.x - start.x;
  const z = spot.z - start.z;
  const along = (x * (end.x - start.x) + z * (end.z - start.z)) / length;
  const across = Math.abs(x * (end.z - start.z) - z * (end.x - start.x)) / length;
  return along > 0 && along < length && across <= thickness / 2;
};

const standsAgainstWall = ({ at, angle, depth }: Piece, { walls }: Plan) => {
  const behind = away(at, facing(angle), -(depth / 2 + 0.05));
  return walls.some((wall) => isInWall(behind, wall));
};

function twoStoreysSideBySide(floor: Plan): Plan {
  const move = ({ x, z }: Spot) => ({ x: x + floor.width + 1, z });
  return {
    ...floor,
    width: floor.width * 2 + 1,
    walls: [...floor.walls, ...floor.walls.map((wall) => ({ ...wall, start: move(wall.start), end: move(wall.end) }))],
    rooms: [...floor.rooms, ...floor.rooms.map((room) => ({ ...room, corners: room.corners.map(move) }))].map((room) =>
      room.kind === "office" ? { ...room, kind: "bedroom" } : room,
    ),
  };
}

describe("furnish", () => {
  it("gives every room of the sample what it needs", () => {
    const { plan, pieces } = SAMPLE_HOME;

    expect(typesIn(plan, pieces, "Bedroom 1")).toStrictEqual(
      expect.arrayContaining(["double-bed", "nightstand", "wardrobe"]),
    );
    expect(typesIn(plan, pieces, "Bedroom 2")).toStrictEqual(
      expect.arrayContaining(["double-bed", "nightstand", "wardrobe"]),
    );
    expect(typesIn(plan, pieces, "Bath")).toStrictEqual(expect.arrayContaining(["bathtub", "toilet", "washbasin"]));
    expect(typesIn(plan, pieces, "Living room")).toStrictEqual(
      expect.arrayContaining(["sofa", "coffee-table", "television", "armchair"]),
    );
    expect(typesIn(plan, pieces, "Kitchen")).toStrictEqual(
      expect.arrayContaining(["fridge", "sink", "stove", "counter", "table-for-four"]),
    );
    expect(typesIn(plan, pieces, "Hall")).toStrictEqual([]);
  });

  it.each(EVAL_HOMES)("leaves walls, doors, windows and ways through clear in $name", ({ plan, pieces }) => {
    expect(pieces.length).toBeGreaterThan(plan.rooms.length);
    expect(problemsWith(plan, pieces)).toStrictEqual(NO_PROBLEMS);
  });

  it("gives the same layout every time", () => {
    expect(furnish(structuredClone(SAMPLE_HOME.plan))).toStrictEqual(SAMPLE_HOME.pieces);
  });

  it.each(FURNISHED)("puts something in an ordinary %s", (kind) => {
    const plan = singleRoom(kind, [4, 3.6]);
    const pieces = furnish(plan);

    expect(pieces.length).toBeGreaterThan(0);
    expect(findFaults(plan, pieces)).toStrictEqual([]);
  });

  it.each(LEFT_EMPTY)("leaves a %s empty", (kind) => {
    expect(furnish(singleRoom(kind, [6, 6]))).toStrictEqual([]);
  });

  it.each(FURNISHED.flatMap((kind) => [0, 20, 45, 90].map((degrees) => ({ kind, degrees }))))(
    "copes with an L-shaped $kind turned by $degrees degrees",
    ({ kind, degrees }) => {
      const plan = roomInAnL(kind, degrees);
      const pieces = furnish(plan);

      expect(pieces.length).toBeGreaterThan(0);
      expect(problemsWith(plan, pieces)).toStrictEqual(NO_PROBLEMS);
    },
  );

  it.each(
    FURNISHED.flatMap((kind) =>
      [
        { width: 0.9, depth: 0.9 },
        { width: 1, depth: 2 },
        { width: 1.5, depth: 1.5 },
        { width: 2, depth: 1.2 },
        { width: 1.2, depth: 4 },
      ].map((size) => ({ kind, ...size })),
    ),
  )("leaves out whatever doesn't fit in a $kind of $width by $depth m", ({ kind, width, depth }) => {
    const plan = singleRoom(kind, [width, depth]);

    expect(problemsWith(plan, furnish(plan))).toStrictEqual(NO_PROBLEMS);
  });

  it("copes with a home that has no rooms", () => {
    expect(furnish({ ...singleRoom("living", [5, 5]), rooms: [] })).toStrictEqual([]);
  });

  it("keeps the way open through a living room too narrow for a sofa facing a television", () => {
    const plan = drawHome({
      walls: [...around(rect(0, 0, 11, 2.4)), [3, 0, 3, 2.4], [8, 0, 8, 2.4]],
      doors: [
        [3, 0.8, 3, 1.6],
        [8, 0.8, 8, 1.6],
      ],
      rooms: [
        ["Hall", "hallway", ...rect(0, 0, 3, 2.4)],
        ["Living room", "living", ...rect(3, 0, 8, 2.4)],
        ["Study", "office", ...rect(8, 0, 11, 2.4)],
      ],
    });
    const pieces = furnish(plan);

    expect(typesIn(plan, pieces, "Living room")).toContain("sofa");
    expect(problemsWith(plan, pieces)).toStrictEqual(NO_PROBLEMS);
  });

  it("protects a way through where a wall simply stops 45 cm short", () => {
    const plan = drawHome({
      walls: [...around(rect(0, 0, 7, 4)), [3.5, 0, 3.5, 3.45]],
      rooms: [
        ["Bedroom", "bedroom", ...rect(0, 0, 3.5, 4)],
        ["Office", "office", ...rect(3.5, 0, 7, 4)],
      ],
    });
    const pieces = furnish(plan);

    expect(typesIn(plan, pieces, "Bedroom")).toContain("double-bed");
    expect(lostRooms(plan, pieces)).toStrictEqual([]);
  });

  it.each([
    { home: "the sample", plan: SAMPLE_HOME.plan },
    { home: "a turned living room", plan: singleRoom("living", [5, 5], 30) },
  ])("turns the sofa to the television, and the backs of large pieces to a wall, in $home", ({ plan }) => {
    const pieces = furnish(plan);
    const sofa = itemAt(
      pieces.filter(({ type }) => type === "sofa"),
      0,
    );
    const screen = itemAt(
      pieces.filter(({ type }) => type === "television"),
      0,
    );
    const look = facing(sofa.angle);
    const ahead = (screen.at.x - sofa.at.x) * look.x + (screen.at.z - sofa.at.z) * look.z;
    const large = pieces.filter(({ type }) => AGAINST_WALLS.has(type));

    expect(ahead / distance(sofa.at, screen.at)).toBeGreaterThan(0.95);
    expect(large.filter((piece) => !standsAgainstWall(piece, plan))).toStrictEqual([]);
  });

  it("stays quick on a plan with 24 rooms, even on a busy machine", () => {
    const plan = twoStoreysSideBySide(
      itemAt(
        EVAL_HOMES.filter(({ name }) => name === "office"),
        0,
      ).plan,
    );
    const before = performance.now();
    const pieces = furnish(plan);
    const milliseconds = performance.now() - before;

    expect(pieces.length).toBeGreaterThan(90);
    expect(milliseconds).toBeLessThan(2000);
  });
});
