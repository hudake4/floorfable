import { readFile } from "node:fs/promises";
import path from "node:path";

import { itemAt } from "../../src/lib/item-at.ts";
import type { Vector } from "./vectors.ts";

export type Triangle = { material: string; corners: [Vector, Vector, Vector] };

export async function readKitModel(folder: string, name: string): Promise<Triangle[]> {
  const source = await readFile(path.join(folder, `${name}.obj`), "utf8");
  const points: Vector[] = [];
  const triangles: Triangle[] = [];
  let material = "";
  for (const line of source.split("\n")) {
    const [word, ...rest] = line.trim().split(/\s+/u);
    if (word === "v") {
      points.push(readPoint(rest));
    } else if (word === "usemtl") {
      material = itemAt(rest, 0);
    } else if (word === "f") {
      triangles.push(...cutIntoTriangles(readFace(rest, points), material));
    }
  }
  return triangles;
}

function readPoint(words: string[]): Vector {
  return [Number(itemAt(words, 0)), Number(itemAt(words, 1)), Number(itemAt(words, 2))];
}

function readFace(words: string[], points: Vector[]): Vector[] {
  return words.map((word) => itemAt(points, Number(itemAt(word.split("/"), 0)) - 1));
}

function cutIntoTriangles(corners: Vector[], material: string): Triangle[] {
  const first = itemAt(corners, 0);
  return corners.slice(2).map((corner, index) => ({ material, corners: [first, itemAt(corners, index + 1), corner] }));
}
