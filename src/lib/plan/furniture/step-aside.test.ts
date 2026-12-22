import { describe, expect, it } from "vitest";

import { SAMPLE_HOME } from "../../../test/furnished-homes.ts";
import { around, rect } from "../../../test/homes.ts";
import { drawHome, spotIn } from "../../../test/turned-homes.ts";
import { walkAbout } from "../../../test/walk-about.ts";
import { distanceToBox, footprint } from "../box.ts";
import { distance, isInside } from "../geometry.ts";
import type { Spot } from "../geometry.ts";
import { away } from "../path.ts";
import { BODY_RADIUS, findBarriers, findStart, step } from "../walk.ts";
import { FURNITURE } from "./catalog.ts";
import type { Piece } from "./catalog.ts";
import { stepAside } from "./step-aside.ts";

const { plan, pieces, surroundings } = SAMPLE_HOME;
const start = findStart(plan, surroundings.barriers).at;

const gapToFurniture = (spot: Spot) => Math.min(...pieces.map((piece) => distanceToBox(spot, footprint(piece))));
const roomAt = (spot: Spot) => plan.rooms.find(({ corners }) => isInside(spot, corners))?.name;

function spotsIn(piece: Piece): Spot[] {
  const { at, along, width, depth } = footprint(piece);
  const across = { x: -along.z, z: along.x };
  return [
    [0, 0],
    [0.4, 0.4],
    [-0.4, 0.4],
    [0.4, -0.4],
    [-0.4, -0.4],
  ].map(([right = 0, down = 0]) => away(away(at, along, right * width), across, down * depth));
}

describe("stepping aside when furniture appears", () => {
  it("finds a clear spot in the same room, wherever a piece lands on someone", () => {
    const connected = walkAbout(plan, start, surroundings.barriers);
    const steps = pieces
      .flatMap((piece) => spotsIn(piece))
      .map((spot) => step(spot, { x: 0, z: 0 }, findBarriers(plan)))
      .map((stood) => ({ stood, next: stepAside(stood, plan, pieces) }));

    expect(Math.min(...steps.map(({ next }) => gapToFurniture(next)))).toBeGreaterThanOrEqual(BODY_RADIUS);
    expect(steps.map(({ next }) => roomAt(next))).toStrictEqual(steps.map(({ stood }) => roomAt(stood)));
    expect(steps.filter(({ next }) => !connected.some((spot) => distance(spot, next) < 0.1))).toStrictEqual([]);
  });

  it("leaves someone who isn't in the way where they are", () => {
    const outside = { x: -4.7244, z: 7.9248 };

    expect(stepAside(start, plan, pieces)).toBe(start);
    expect(stepAside(outside, plan, pieces)).toBe(outside);
  });

  it("finds the way out of a 45 cm alcove, not through its wall, when a plant appears in it", () => {
    const home = drawHome({
      walls: [...around(rect(0, 0, 4, 4)), [0.57, 0, 0.57, 1.6]],
      rooms: [["Bedroom", "bedroom", ...rect(0, 0, 4, 4)]],
    });
    const plant: Piece = { type: "plant", at: spotIn([4, 4], 0)(0.285, 0.6), angle: 0, ...FURNITURE.plant };
    const next = stepAside(plant.at, home, [plant]);

    expect(distanceToBox(next, footprint(plant))).toBeGreaterThanOrEqual(BODY_RADIUS);
    expect(distance(next, plant.at)).toBeLessThan(0.6);
    expect(Math.abs(next.x - plant.at.x)).toBeLessThan(0.1);
  });
});
