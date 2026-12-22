import { itemAt } from "../../src/lib/item-at.ts";
import { FURNITURE } from "../../src/lib/plan/furniture/catalog.ts";
import type { FurnitureType } from "../../src/lib/plan/furniture/catalog.ts";
import { readKitModel } from "./kit-model.ts";
import type { Triangle } from "./kit-model.ts";
import { KIT_COLORS, RECIPES } from "./recipes.ts";
import type { Part } from "./recipes.ts";
import { roundVector, vectorBounds } from "./vectors.ts";
import type { Vector } from "./vectors.ts";

export type PieceMesh = { type: FurnitureType; positions: Vector[]; colors: string[]; indices: number[] };

const SIZE_TOLERANCE = 0.006;

export async function buildPiece(folder: string, type: FurnitureType): Promise<PieceMesh> {
  const { parts, colors: ownColors } = RECIPES[type];
  const placed = await Promise.all(parts.map(async (part) => placePart(await readKitModel(folder, part.model), part)));
  const triangles = placed.flat();
  checkSize(type, triangles);
  return shareCorners(type, triangles, { ...KIT_COLORS, ...ownColors });
}

function placePart(triangles: Triangle[], { size, at = [0, 0, 0], turn = 0 }: Part): Triangle[] {
  const { low, high } = vectorBounds(triangles.flatMap(({ corners }) => corners));
  const angle = ((turn + 180) * Math.PI) / 180;
  const cos = Math.cos(angle);
  const sin = Math.sin(angle);
  const move = ([kitX, kitY, kitZ]: Vector): Vector => {
    const x = ((kitX - (low[0] + high[0]) / 2) / (high[0] - low[0])) * size[0];
    const y = ((kitY - low[1]) / (high[1] - low[1])) * size[1];
    const z = ((kitZ - (low[2] + high[2]) / 2) / (high[2] - low[2])) * size[2];
    return [x * cos + z * sin + at[0], y + at[1], -x * sin + z * cos + at[2]];
  };
  return triangles.map(({ material, corners: [first, second, third] }) => ({
    material,
    corners: [move(first), move(second), move(third)],
  }));
}

function checkSize(type: FurnitureType, triangles: Triangle[]): void {
  const { low, high } = vectorBounds(triangles.flatMap(({ corners }) => corners));
  const { width, height, depth } = FURNITURE[type];
  const wanted = [-width / 2, 0, -depth / 2, width / 2, height, depth / 2];
  const differences = [...low, ...high].map((edge, index) => Math.abs(edge - itemAt(wanted, index)));
  if (Math.max(...differences) > SIZE_TOLERANCE) {
    throw new Error(
      `The ${type} runs from ${roundVector(low).join(" ")} to ${roundVector(high).join(" ")}, not its real size.`,
    );
  }
}

function shareCorners(type: FurnitureType, triangles: Triangle[], palette: Record<string, string>): PieceMesh {
  const mesh: PieceMesh = { type, positions: [], colors: [], indices: [] };
  const known = new Map<string, number>();
  for (const { material, corners } of triangles) {
    const color = palette[material];
    if (color === undefined) {
      throw new Error(`The ${type} uses ${material}, which has no colour.`);
    }
    for (const corner of corners.map((point) => roundVector(point))) {
      const key = `${color} ${corner.join(" ")}`;
      const index = known.get(key) ?? known.size;
      if (!known.has(key)) {
        known.set(key, index);
        mesh.positions.push(corner);
        mesh.colors.push(color);
      }
      mesh.indices.push(index);
    }
  }
  return mesh;
}
