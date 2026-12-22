import { describe, expect, it } from "vitest";

import { courtyard, threeRooms } from "../../test/homes.ts";
import type { Line } from "../../test/homes.ts";
import { itemAt } from "../item-at.ts";
import { samplePlan } from "../sample.ts";
import { buildPlan } from "./build.ts";
import { findLanding, planArrival } from "./entrance.ts";
import { findFrontDoors } from "./front-doors.ts";
import type { FrontDoor } from "./front-doors.ts";
import { FURNITURE } from "./furniture/catalog.ts";
import type { Piece } from "./furniture/catalog.ts";
import { furnitureBarriers } from "./furniture/solid.ts";
import { isInside } from "./geometry.ts";
import type { Spot } from "./geometry.ts";
import type { Plan } from "./model.ts";
import { surroundingsOf } from "./surroundings.ts";
import { findBarriers, findStart, forward, isClear, step } from "./walk.ts";

const HALL: Line = [1, 6, 1.9, 6];
const LIVING: Line = [4, 6, 4.9, 6];
const GARAGE: Line = [7.3, 6, 9.7, 6];

const arrive = (plan: Plan, extra: Piece[] = []) => planArrival(surroundingsOf(plan, extra));
const roomAt = (plan: Plan, spot: Spot) => plan.rooms.find(({ corners }) => isInside(spot, corners))?.name;
const placeWardrobe = (x: number, z: number): Piece => ({
  type: "wardrobe",
  at: { x, z },
  angle: 0,
  width: 1,
  depth: 1,
  height: FURNITURE.wardrobe.height,
});
const blockDoor = ({ middle }: FrontDoor) => placeWardrobe(middle.x, middle.z - 0.7);
const firstDoorOf = (plan: Plan) => itemAt(findFrontDoors(plan), 0);

function walkBackOut(plan: Plan): Spot {
  const { at, door } = arrive(plan);
  if (!door) {
    throw new Error("This home has a front door.");
  }
  return step(at, { x: -door.inward.x * 1.8, z: -door.inward.z * 1.8 }, findBarriers(plan));
}

describe("planArrival", () => {
  it("enters the sample apartment through its front door, facing in", () => {
    const plan = buildPlan(samplePlan);
    const arrival = arrive(plan);

    expect(findFrontDoors(plan)).toHaveLength(1);
    expect(roomAt(plan, arrival.at)).toBe("Living room");
    expect(plan.depth / 2 - arrival.at.z).toBeLessThan(1.5);
    expect(forward(arrival.heading).z).toBeLessThan(-0.7);
  });

  it.each([
    { home: "a hall", plan: threeRooms([HALL]) },
    { home: "a living room", plan: threeRooms([LIVING]) },
    { home: "a narrow court", plan: courtyard(1.4) },
    { home: "a wide court", plan: courtyard(4) },
    { home: "the side of a narrow court", plan: courtyard(1.4, "side") },
    { home: "the side of a wide court", plan: courtyard(3, "side") },
  ])("lands clear of walls and able to walk back out through $home", ({ plan }) => {
    expect(isClear(arrive(plan).at, findBarriers(plan))).toBe(true);
    expect(roomAt(plan, walkBackOut(plan))).toBeUndefined();
  });

  it("stops short of furniture, and turns away from a wall close ahead", () => {
    const plan = threeRooms([HALL]);
    const open = arrive(plan);
    const wardrobe = placeWardrobe(firstDoorOf(plan).middle.x, open.at.z - 0.5);
    const near = arrive(plan, [wardrobe]);

    expect(near.door).not.toBeNull();
    expect(near.at.z).toBeGreaterThan(open.at.z);
    expect(isClear(near.at, furnitureBarriers([wardrobe]))).toBe(true);
    expect(near.heading).not.toBeCloseTo(open.heading);
  });

  it("tries the next door when the way in is blocked", () => {
    const plan = threeRooms([HALL, LIVING]);
    const hall = firstDoorOf(plan);
    const blocked = blockDoor(hall);

    expect(findLanding(hall, surroundingsOf(plan, [blocked]).barriers)).toBeNull();
    expect(arrive(plan, [blocked]).door?.into?.name).toBe("Living");
  });

  it.each([
    { reason: "there's no outside door", plan: threeRooms([]), extra: [] },
    { reason: "there's only a garage door", plan: threeRooms([GARAGE]), extra: [] },
    {
      reason: "the door is blocked",
      plan: threeRooms([LIVING]),
      extra: [blockDoor(firstDoorOf(threeRooms([LIVING])))],
    },
    { reason: "it's too tight outside the door to come down", plan: courtyard(0.5, "side"), extra: [] },
  ])("uses the largest room's starting spot when $reason", ({ plan, extra }) => {
    const { at, heading, door, approach } = arrive(plan, extra);

    expect(door).toBeNull();
    expect(approach).not.toBeNull();
    expect({ at, heading }).toStrictEqual(findStart(plan, surroundingsOf(plan, extra).barriers));
  });

  it("moves the usual starting spot out of anything standing on it", () => {
    const plan = threeRooms([]);
    const usual = findStart(plan, findBarriers(plan)).at;
    const table = placeWardrobe(usual.x + 0.2, usual.z + 0.1);

    expect(isClear(arrive(plan, [table]).at, furnitureBarriers([table]))).toBe(true);
  });

  it("copes with a plan that names no rooms", () => {
    const plan = { ...threeRooms([]), rooms: [] };

    expect(isClear(arrive(plan).at, findBarriers(plan))).toBe(true);
  });
});
