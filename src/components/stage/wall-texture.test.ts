import { Vector2, Vector3 } from "three";
import type { BufferGeometry } from "three";
import { describe, expect, it } from "vitest";

import { buildPlan } from "../../lib/plan/build.ts";
import type { Wall } from "../../lib/plan/model.ts";
import { samplePlan } from "../../lib/sample.ts";
import { solidWalls } from "./wall-geometry.ts";

type Corner = { at: Vector3; facing: Vector3; spot: Vector2 };
type Side = [Corner, Corner, Corner, Corner];

const angledWall: Wall = {
  start: { x: 0, z: 0 },
  end: { x: 3, z: 4 },
  length: 5,
  thickness: 0.2,
  exterior: false,
  extendStart: 0,
  extendEnd: 0,
  openings: [{ kind: "window", from: 1, to: 2 }],
};

function cornersOf(shape: BufferGeometry): Corner[] {
  const position = shape.getAttribute("position");
  const normal = shape.getAttribute("normal");
  const uv = shape.getAttribute("uv");
  return Array.from({ length: position.count }, (_, corner) => ({
    at: new Vector3(position.getX(corner), position.getY(corner), position.getZ(corner)),
    facing: new Vector3(normal.getX(corner), normal.getY(corner), normal.getZ(corner)),
    spot: new Vector2(uv.getX(corner), uv.getY(corner)),
  }));
}

function sidesOf(corners: Corner[]): Side[] {
  return Array.from({ length: corners.length / 4 }, (_, side) => {
    const [first, second, third, fourth] = corners.slice(side * 4, side * 4 + 4);
    if (!first || !second || !third || !fourth) {
      throw new Error("Every side has four corners.");
    }
    return [first, second, third, fourth];
  });
}

const stretchOf = (one: Corner, other: Corner) =>
  Math.abs(one.spot.distanceTo(other.spot) - one.at.distanceTo(other.at));

const describePlace = ({ at, facing }: Corner) =>
  [...at.toArray(), ...facing.toArray()].map((value) => Math.round(value * 1000) + 0).join(" ");

function isMirrored([first, second, third]: Side): boolean {
  const turn = second.spot.clone().sub(first.spot).cross(third.spot.clone().sub(first.spot));
  const outward = second.at.clone().sub(first.at).cross(third.at.clone().sub(first.at));
  return Math.sign(turn) !== Math.sign(outward.dot(first.facing));
}

function jumpsWhereBlocksMeet(corners: Corner[]): number[] {
  const seen = new Map<string, Corner>();
  const jumps: number[] = [];
  for (const corner of corners) {
    const place = describePlace(corner);
    const neighbour = seen.get(place);
    if (neighbour) {
      jumps.push(corner.spot.distanceTo(neighbour.spot));
    }
    seen.set(place, corner);
  }
  return jumps;
}

describe("texture positions on walls", () => {
  const corners = cornersOf(solidWalls(buildPlan(samplePlan).walls));
  const sides = sidesOf(corners);

  it("are in metres on every side, end and top, so nothing is stretched", () => {
    const stretches = sides.flatMap(([first, second, third, fourth]) => [
      stretchOf(first, second),
      stretchOf(second, fourth),
      stretchOf(third, fourth),
      stretchOf(first, third),
      stretchOf(first, fourth),
    ]);

    expect(Math.max(...stretches)).toBeLessThan(0.00005);
  });

  it("run on unbroken where blocks meet around doors and windows", () => {
    const jumps = jumpsWhereBlocksMeet(corners);

    expect(jumps.length).toBeGreaterThan(20);
    expect(Math.max(...jumps)).toBeLessThan(0.002);
  });

  it("aren't mirrored, which would turn bumps into dents", () => {
    expect(sides.filter((side) => isMirrored(side))).toHaveLength(0);
  });

  it("keep their scale on an angled wall", () => {
    const long = cornersOf(solidWalls([angledWall])).filter(({ facing }) => Math.abs(facing.x - 0.8) < 1e-4);
    const along = long.map(({ spot }) => spot.x);

    expect(Math.max(...along) - Math.min(...along)).toBeCloseTo(5, 4);
    expect(Math.max(...long.map(({ spot, at }) => Math.abs(spot.y - at.y)))).toBeLessThan(0.00001);
  });
});
