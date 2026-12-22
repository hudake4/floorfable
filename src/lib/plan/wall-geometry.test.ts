import * as THREE from "three";
import { describe, expect, it } from "vitest";
import { samplePlan } from "../sample.ts";
import { buildPlan, wallPieces, WALL_HEIGHT, type Wall } from "./build.ts";
import { solidWalls } from "./wall-geometry.ts";

describe("solidWalls", () => {
  const { walls, width, depth } = buildPlan(samplePlan);
  const shape = solidWalls(walls);
  const position = shape.getAttribute("position");
  const normal = shape.getAttribute("normal");
  const color = shape.getAttribute("color");

  it("joins every solid block, and no glass, into one shape drawn in one go", () => {
    const blocks = walls.flatMap(wallPieces).filter((p) => p.material === "wall");
    expect(position.count).toBe(blocks.length * 24);
    expect(shape.groups).toHaveLength(0);
  });

  it("stands the walls where the plan puts them", () => {
    shape.computeBoundingBox();
    const { min, max } = shape.boundingBox!;
    const outer = Math.max(...walls.map((w) => w.thickness));
    // Plans are centred on the origin and stand on the floor.
    expect(max.x).toBeCloseTo((width + outer) / 2, 2);
    expect(max.z).toBeCloseTo((depth + outer) / 2, 2);
    expect(min.x).toBeCloseTo(-max.x, 2);
    expect(min.z).toBeCloseTo(-max.z, 2);
    expect(min.y).toBeCloseTo(0, 5);
    expect(max.y).toBeCloseTo(WALL_HEIGHT, 5);
  });

  it("turns an angled wall the right way", () => {
    const wall: Wall = { start: { x: 0, z: 0 }, end: { x: 3, z: 4 }, length: 5, thickness: 0.2, exterior: false, extendStart: 0, extendEnd: 0, openings: [] };
    const at = solidWalls([wall]).getAttribute("position");
    for (let i = 0; i < at.count; i++) {
      const along = (at.getX(i) * 3 + at.getZ(i) * 4) / 5;
      const across = (at.getX(i) * 4 - at.getZ(i) * 3) / 5;
      expect(Math.min(Math.abs(along), Math.abs(along - 5))).toBeCloseTo(0, 5);
      expect(Math.abs(across)).toBeCloseTo(0.1, 5);
    }
  });

  it("copes with no walls", () => {
    expect(solidWalls([]).getAttribute("position")).toBeUndefined();
  });

  it("darkens only the cut tops", () => {
    const [dark, white] = [new THREE.Color("#12302a"), new THREE.Color("#f4f6f1")];
    for (let i = 0; i < position.count; i++) {
      const isCutTop = normal.getY(i) > 0.9 && Math.abs(position.getY(i) - WALL_HEIGHT) < 1e-5;
      const { r, g, b } = isCutTop ? dark : white;
      expect(color.getX(i)).toBeCloseTo(r, 6);
      expect(color.getY(i)).toBeCloseTo(g, 6);
      expect(color.getZ(i)).toBeCloseTo(b, 6);
    }
  });

  describe("texture positions", () => {
    const uv = shape.getAttribute("uv");
    /** The corners of each side of each block, four at a time. */
    const sides = Array.from({ length: position.count / 4 }, (_, side) => [0, 1, 2, 3].map((i) => side * 4 + i));
    const at = (i: number) => new THREE.Vector3().fromBufferAttribute(position, i);
    const spot = (i: number) => new THREE.Vector2().fromBufferAttribute(uv as THREE.BufferAttribute, i);

    it("are in metres on every side, end and top, so nothing is stretched", () => {
      for (const [a, b, c, d] of sides as [number, number, number, number][]) {
        for (const [p, q] of [[a, b], [b, d], [c, d], [a, d]] as const) expect(spot(p).distanceTo(spot(q))).toBeCloseTo(at(p).distanceTo(at(q)), 4);
      }
    });

    it("run on unbroken around doors and windows", () => {
      // Wherever two blocks of a wall share a corner on the same face, they agree on its texture position.
      const seen = new Map<string, THREE.Vector2>();
      let shared = 0;
      for (let i = 0; i < position.count; i++) {
        const key = [at(i).x, at(i).y, at(i).z, normal.getX(i), normal.getY(i), normal.getZ(i)].map((n) => (Math.round(n * 1000) || 0).toString()).join();
        const other = seen.get(key);
        if (other) {
          expect(spot(i).distanceTo(other)).toBeLessThan(0.002);
          shared++;
        }
        seen.set(key, spot(i));
      }
      expect(shared).toBeGreaterThan(20);
    });

    it("aren't mirrored, which would turn bumps into dents", () => {
      for (const [a, b, c] of sides as [number, number, number, number][]) {
        const [u, v] = [spot(b).sub(spot(a)), spot(c).sub(spot(a))];
        const facing = at(b).sub(at(a)).cross(at(c).sub(at(a)));
        expect(Math.sign(u.cross(v))).toBe(Math.sign(facing.dot(new THREE.Vector3().fromBufferAttribute(normal, a))));
      }
    });

    it("keep their scale on an angled wall", () => {
      const wall: Wall = { start: { x: 0, z: 0 }, end: { x: 3, z: 4 }, length: 5, thickness: 0.2, exterior: false, extendStart: 0, extendEnd: 0, openings: [{ kind: "window", from: 1, to: 2 }] };
      const angled = solidWalls([wall]);
      const [p, t] = [angled.getAttribute("position"), angled.getAttribute("uv")];
      const long = Array.from({ length: p.count }, (_, i) => i).filter((i) => Math.abs(angled.getAttribute("normal").getX(i) - 0.8) < 1e-4);
      const along = long.map((i) => t.getX(i));
      expect(Math.max(...along) - Math.min(...along)).toBeCloseTo(5, 4);
      for (const i of long) expect(t.getY(i)).toBeCloseTo(p.getY(i), 5);
    });
  });
});
