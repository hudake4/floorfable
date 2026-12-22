import { describe, expect, it } from "vitest";

import { EVAL_HOMES, SAMPLE_HOME } from "../../test/furnished-homes.ts";
import type { FurnishedHome } from "../../test/furnished-homes.ts";
import { reachableRooms } from "../../test/walk-about.ts";
import { itemAt } from "../item-at.ts";
import { distanceToBox, footprint } from "./box.ts";
import { planArrival } from "./entrance.ts";
import { stepAside } from "./furniture/step-aside.ts";
import type { Spot } from "./geometry.ts";
import { away } from "./path.ts";
import { surroundingsOf } from "./surroundings.ts";
import { BODY_RADIUS, findBarriers, findStart, isClear, step } from "./walk.ts";

const EIGHT_WAYS = Array.from({ length: 8 }, (_, index) => {
  const angle = (index * Math.PI) / 4;
  return { x: Math.sin(angle), z: Math.cos(angle) };
});

const gapToFurniture = ({ pieces }: FurnishedHome, { x, z }: Spot) =>
  Math.min(...pieces.map((piece) => distanceToBox({ x, z }, footprint(piece))));

const canStandAt = (home: FurnishedHome, spot: Spot) =>
  gapToFurniture(home, spot) >= BODY_RADIUS && isClear(spot, findBarriers(home.plan));

describe("walking among furniture", () => {
  const { plan, pieces, surroundings } = SAMPLE_HOME;
  const walls = findBarriers(plan);

  it.each(EVAL_HOMES)("starts clear of furniture, with every room in reach, in $name", (home) => {
    const { barriers } = home.surroundings;
    const { at } = findStart(home.plan, barriers);

    expect(gapToFurniture(home, at)).toBeGreaterThan(BODY_RADIUS);
    expect(reachableRooms(home.plan, at, barriers)).toStrictEqual(home.plan.rooms.map(({ name }) => name));
  });

  it("stops at every piece, from every side", () => {
    const walks = pieces.flatMap(({ at }) => EIGHT_WAYS.map((way) => ({ from: away(at, way, 1.6), to: at })));
    const possible = walks.filter(({ from }) => canStandAt(SAMPLE_HOME, from));
    const ends = possible.map(({ from, to }) =>
      step(from, { x: to.x - from.x, z: to.z - from.z }, surroundings.barriers),
    );

    expect(ends.length).toBeGreaterThan(pieces.length);
    expect(Math.min(...ends.map((end) => gapToFurniture(SAMPLE_HOME, end)))).toBeGreaterThan(BODY_RADIUS - 0.03);
  });

  it("walks straight through where a table stood once furniture is hidden", () => {
    const table = itemAt(
      pieces.filter(({ type }) => type === "coffee-table"),
      0,
    );
    const from = { x: table.at.x - 0.9, z: table.at.z };

    expect(step(from, { x: 1.8, z: 0 }, walls).x).toBeCloseTo(from.x + 1.8);
    expect(step(from, { x: 1.8, z: 0 }, surroundings.barriers).x).toBeLessThan(from.x + 1);
  });
});

describe("arriving in a furnished home", () => {
  it.each([SAMPLE_HOME, ...EVAL_HOMES])("keeps the same door and lands clear of furniture in $name", (home) => {
    const arrival = planArrival(home.surroundings);
    const inBareHome = planArrival(surroundingsOf(home.plan, []));

    expect(home.pieces.length).toBeGreaterThan(0);
    expect(arrival.door?.middle).toStrictEqual(inBareHome.door?.middle);
    expect(arrival.approach).not.toBeNull();
    expect(isClear(arrival.at, home.surroundings.barriers)).toBe(true);
    expect(stepAside(arrival.at, home.plan, home.pieces)).toStrictEqual(arrival.at);
  });
});
