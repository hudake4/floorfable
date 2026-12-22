import { BoxGeometry, BufferGeometry, GridHelper, Group, InstancedMesh, Mesh, PlaneGeometry, Scene } from "three";
import type { Object3D } from "three";
import { describe, expect, it } from "vitest";

import { drawWithoutGround, liesUnderfoot } from "./underfoot.ts";

const flat = new PlaneGeometry(4, 4).rotateX(-Math.PI / 2);
const block = new BoxGeometry(1, 1, 1);

function placed<Thing extends Object3D>(thing: Thing, height: number): Thing {
  thing.position.y = height;
  thing.updateMatrixWorld();
  return thing;
}

describe("liesUnderfoot", () => {
  it("is true of floors, the mat and its lines", () => {
    expect(liesUnderfoot(placed(new Mesh(flat), 0))).toBe(true);
    expect(liesUnderfoot(placed(new Mesh(flat), -0.03))).toBe(true);
    expect(liesUnderfoot(placed(new GridHelper(4, 4), -0.025))).toBe(true);
  });

  it("is false of anything that rises above the floor, and of what has no shape", () => {
    expect(liesUnderfoot(placed(new Mesh(block), 0.5))).toBe(false);
    expect(liesUnderfoot(placed(new Mesh(flat), 2.5))).toBe(false);
    expect(liesUnderfoot(new Mesh(new BufferGeometry()))).toBe(false);
    expect(liesUnderfoot(new Group())).toBe(false);
    expect(liesUnderfoot(placed(new InstancedMesh(flat, undefined, 3), 0))).toBe(false);
  });
});

describe("drawWithoutGround", () => {
  const floor = placed(new Mesh(flat), 0);
  const lamp = placed(new Mesh(block), 1);
  const scene = new Scene().add(floor.add(lamp));
  const findMasks = () => [floor.layers.mask, lamp.layers.mask];

  it("hides the floor but not what stands on it, and then shows it again", () => {
    let whileDrawing: number[] = [];
    drawWithoutGround(scene, () => {
      whileDrawing = findMasks();
    });

    expect(whileDrawing).toStrictEqual([0, 1]);
    expect(findMasks()).toStrictEqual([1, 1]);
  });

  it("shows the floor again even if drawing fails", () => {
    expect(() =>
      drawWithoutGround(scene, () => {
        throw new Error("The graphics card is gone.");
      }),
    ).toThrow("The graphics card is gone.");
    expect(findMasks()).toStrictEqual([1, 1]);
  });
});
