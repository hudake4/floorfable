import { describe, expect, it } from "vitest";

import { around, buildHome, rect, threeRooms } from "../../test/homes.ts";
import type { Line } from "../../test/homes.ts";
import { itemAt } from "../item-at.ts";
import { findFrontDoors } from "./front-doors.ts";
import type { Plan } from "./model.ts";

const HALL: Line = [1, 6, 1.9, 6];
const LIVING: Line = [4, 6, 4.9, 6];
const GARAGE: Line = [7.3, 6, 9.7, 6];
const GARAGE_SIDE: Line = [10, 1, 10, 1.9];
const OFF_PATIO: Line = [6, 2, 6, 2.9];
const PATIO_GATE: Line = [10, 2, 10, 2.9];

const roomsBehind = (plan: Plan) => findFrontDoors(plan).map(({ into }) => into?.name);

const withPatio = (doors: Line[]) =>
  buildHome({
    outer: around(rect(0, 0, 10, 6)),
    inner: [[6, 0, 6, 6]],
    doors,
    rooms: [
      ["Hall", "hallway", ...rect(0, 0, 3, 6)],
      ["Kitchen", "kitchen", ...rect(3, 0, 6, 6)],
      ["Patio", "outdoor", ...rect(6, 0, 10, 6)],
    ],
  });

const withUnnamedSpace = (doorWidth: number) => ({ ...threeRooms([[4, 6, 4 + doorWidth, 6]]), rooms: [] });

describe("findFrontDoors", () => {
  it("takes the only door to the outside", () => {
    expect(roomsBehind(threeRooms([LIVING]))).toStrictEqual(["Living"]);
  });

  it("prefers a hallway, then a living room, then anywhere else, and never a garage", () => {
    const plan = threeRooms([GARAGE, GARAGE_SIDE, LIVING, HALL]);
    const hall = itemAt(plan.rooms, 0);
    const kitchen = { ...hall, name: "Kitchen", kind: "kitchen" as const };

    expect(roomsBehind(plan)).toStrictEqual(["Hall", "Living"]);
    expect(hall.name).toBe("Hall");
    expect(roomsBehind({ ...plan, rooms: [kitchen, ...plan.rooms.slice(1)] })).toStrictEqual(["Living", "Kitchen"]);
  });

  it("goes by what's on each side, not by which walls are marked as outside ones", () => {
    expect(roomsBehind(threeRooms([LIVING, HALL], false))).toStrictEqual(["Hall", "Living"]);
  });

  it("finds none when there's only a garage door, or no outside door", () => {
    expect(findFrontDoors(threeRooms([GARAGE, GARAGE_SIDE]))).toStrictEqual([]);
    expect(findFrontDoors(threeRooms([]))).toStrictEqual([]);
  });

  it("uses a door off a patio only if there's no other, and never the patio's own gate", () => {
    const onlyPatio = findFrontDoors(withPatio([OFF_PATIO, PATIO_GATE]));
    const both = findFrontDoors(withPatio([OFF_PATIO, LIVING]));

    expect(onlyPatio.map(({ middle }) => middle.x)).toStrictEqual([1]);
    expect(both).toHaveLength(2);
    expect(both[0]?.middle.z).toBeCloseTo(3);
  });

  it("accepts a door into a space nobody named, unless it's as wide as a garage's", () => {
    expect(findFrontDoors(withUnnamedSpace(0.9))).toHaveLength(1);
    expect(findFrontDoors(withUnnamedSpace(2.4))).toStrictEqual([]);
  });
});
