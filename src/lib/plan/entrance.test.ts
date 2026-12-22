import { describe, expect, it } from "vitest";
import { around, courtyard, home, rect, threeRooms } from "../../test/homes.ts";
import { samplePlan } from "../sample.ts";
import { buildPlan, isInside, type Plan, type Spot } from "./build.ts";
import { findFrontDoors, findLanding, planArrival } from "./entrance.ts";
import { findBarriers, findStart, forward, isClear, step, type Barrier } from "./walk.ts";

const arrive = (plan: Plan, extra: Barrier[] = []) => planArrival(plan, [...findBarriers(plan), ...extra]);
const roomAt = (plan: Plan, p: Spot) => plan.rooms.find((r) => isInside(p, r.corners))?.name;
/** Something solid across the whole width of a spot, like a wardrobe. */
const furniture = (x: number, z: number, size = 0.5): Barrier => ({ start: { x: x - size, z }, end: { x: x + size, z }, length: size * 2, halfThickness: size });

const HALL: [number, number, number, number] = [1, 6, 1.9, 6];
const LIVING: [number, number, number, number] = [4, 6, 4.9, 6];
const GARAGE: [number, number, number, number] = [7.3, 6, 9.7, 6];
const GARAGE_SIDE: [number, number, number, number] = [10, 1, 10, 1.9];
const OFF_PATIO: [number, number, number, number] = [6, 2, 6, 2.9];
const STREET: [number, number, number, number] = [4, 6, 4.9, 6];

describe("findFrontDoors", () => {
  it("takes the only door to the outside", () => {
    expect(findFrontDoors(threeRooms([LIVING])).map((d) => d.into?.name)).toEqual(["Living"]);
  });

  it("prefers a hallway, then a living room, then anywhere else, and never a garage", () => {
    const plan = threeRooms([GARAGE, GARAGE_SIDE, LIVING, HALL]);
    expect(findFrontDoors(plan).map((d) => d.into?.name)).toEqual(["Hall", "Living"]);
    const kitchen = { ...plan, rooms: plan.rooms.map((r) => (r.name === "Hall" ? { ...r, name: "Kitchen", kind: "kitchen" as const } : r)) };
    expect(findFrontDoors(kitchen).map((d) => d.into?.name)).toEqual(["Living", "Kitchen"]);
  });

  it("goes by what's on each side, not by which walls are marked as outside ones", () => {
    expect(findFrontDoors(threeRooms([LIVING, HALL], false)).map((d) => d.into?.name)).toEqual(["Hall", "Living"]);
  });

  it("finds none when there's only a garage door, or no outside door", () => {
    expect(findFrontDoors(threeRooms([GARAGE, GARAGE_SIDE]))).toEqual([]);
    expect(findFrontDoors(threeRooms([]))).toEqual([]);
  });

  it("uses a door off a patio only if there's no other", () => {
    const patio = (doors: [number, number, number, number][]) =>
      home({
        outer: around(rect(0, 0, 10, 6)),
        inner: [[6, 0, 6, 6]],
        doors,
        rooms: [["Hall", "hallway", ...rect(0, 0, 3, 6)], ["Kitchen", "kitchen", ...rect(3, 0, 6, 6)], ["Patio", "outdoor", ...rect(6, 0, 10, 6)]],
      });
    // The patio's own gate, from the street onto the patio, isn't a way indoors.
    expect(findFrontDoors(patio([OFF_PATIO, [10, 2, 10, 2.9]])).map((d) => d.middle.x)).toEqual([1]);
    const both = findFrontDoors(patio([OFF_PATIO, STREET]));
    expect(both).toHaveLength(2);
    expect(both[0]!.middle.z).toBeCloseTo(3);
  });

  it("accepts a door into a space nobody named, unless it's as wide as a garage's", () => {
    const plan = (width: number) => ({ ...threeRooms([[4, 6, 4 + width, 6]]), rooms: [] });
    expect(findFrontDoors(plan(0.9))).toHaveLength(1);
    expect(findFrontDoors(plan(2.4))).toEqual([]);
  });
});

describe("planArrival", () => {
  it("enters the sample apartment through its front door, facing in", () => {
    const plan = buildPlan(samplePlan);
    const arrival = arrive(plan);
    expect(findFrontDoors(plan)).toHaveLength(1);
    expect(roomAt(plan, arrival.at)).toBe("Living room");
    expect(plan.depth / 2 - arrival.at.z).toBeLessThan(1.5);
    expect(forward(arrival.heading).z).toBeLessThan(-0.7);
  });

  it("lands clear of walls and able to walk back out", () => {
    for (const plan of [threeRooms([HALL]), threeRooms([LIVING]), courtyard(1.4), courtyard(4), courtyard(1.4, "side"), courtyard(3, "side")]) {
      const barriers = findBarriers(plan);
      const { at, door } = planArrival(plan, barriers);
      expect(isClear(at, barriers)).toBe(true);
      const out = step(at, { x: -door!.inward.x * 1.8, z: -door!.inward.z * 1.8 }, barriers);
      expect(roomAt(plan, out)).toBeUndefined();
    }
  });

  it("stops short of furniture, and turns away from a wall close ahead", () => {
    const plan = threeRooms([HALL]);
    const open = arrive(plan);
    const near = arrive(plan, [furniture(open.door!.middle.x, open.at.z - 0.5)]);
    expect(near.door).not.toBeNull();
    expect(near.at.z).toBeGreaterThan(open.at.z);
    expect(isClear(near.at, [furniture(open.door!.middle.x, open.at.z - 0.5)])).toBe(true);
    expect(near.heading).not.toBeCloseTo(open.heading);
  });

  it("tries the next door when the way in is blocked", () => {
    const plan = threeRooms([HALL, LIVING]);
    const [hall] = findFrontDoors(plan);
    const blocked = furniture(hall!.middle.x, hall!.middle.z - 0.7);
    expect(findLanding(hall!, [...findBarriers(plan), blocked])).toBeNull();
    expect(arrive(plan, [blocked]).door!.into!.name).toBe("Living");
  });

  it("uses the largest room's starting spot when there's no way in through a door", () => {
    const blocked = threeRooms([LIVING]);
    const [door] = findFrontDoors(blocked);
    for (const [plan, extra] of [
      [threeRooms([]), []],
      [threeRooms([GARAGE]), []],
      [blocked, [furniture(door!.middle.x, door!.middle.z - 0.7)]],
      // Too tight outside the door for the camera to come down.
      [courtyard(0.5, "side"), []],
    ] as [Plan, Barrier[]][]) {
      const arrival = arrive(plan, extra);
      expect(arrival.door).toBeNull();
      expect(arrival.approach).not.toBeNull();
      expect({ at: arrival.at, heading: arrival.heading }).toEqual(findStart(plan, [...findBarriers(plan), ...extra]));
    }
  });

  it("moves the usual starting spot out of anything standing on it", () => {
    const plan = threeRooms([]);
    const usual = findStart(plan, findBarriers(plan)).at;
    const table = furniture(usual.x + 0.2, usual.z + 0.1);
    expect(isClear(arrive(plan, [table]).at, [table])).toBe(true);
  });

  it("copes with a plan that names no rooms", () => {
    const plan = { ...threeRooms([]), rooms: [] };
    expect(isClear(arrive(plan).at, findBarriers(plan))).toBe(true);
  });
});
