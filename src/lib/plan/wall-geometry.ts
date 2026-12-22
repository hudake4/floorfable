import * as THREE from "three";
import { mergeGeometries } from "three/addons/utils/BufferGeometryUtils.js";
import { pointOnWall, wallPieces, WALL_HEIGHT, type Wall, type WallPiece } from "./build.ts";

const FOAM = new THREE.Color("#f4f6f1");
const CUT_EDGE = new THREE.Color("#12302a");
/** Where a box keeps the four corners of its top side. */
const TOP_CORNERS = [8, 9, 10, 11];

/** Where a piece of a wall sits, and how far it's turned. */
export function placePiece(wall: Wall, piece: WallPiece) {
  const { x, z } = pointOnWall(wall, (piece.from + piece.to) / 2);
  return {
    position: [x, (piece.bottom + piece.top) / 2, z] as [number, number, number],
    angle: -Math.atan2(wall.end.z - wall.start.z, wall.end.x - wall.start.x),
  };
}

/**
 * Every solid part of every wall as one shape. The graphics card then draws the walls in one
 * go; as separate blocks with a material per side, they took hundreds.
 */
export function solidWalls(walls: Wall[]): THREE.BufferGeometry {
  const blocks = walls.flatMap((wall) =>
    wallPieces(wall)
      .filter((p) => p.material === "wall")
      .map((p) => {
        const { position, angle } = placePiece(wall, p);
        const block = new THREE.BoxGeometry(p.to - p.from, p.top - p.bottom, wall.thickness).rotateY(angle).translate(...position);
        // Sides are white foam board; the top is dark like the cut walls on a drawn plan.
        const colors = new THREE.BufferAttribute(new Float32Array(block.getAttribute("position").count * 3), 3);
        for (let i = 0; i < colors.count; i++) {
          const { r, g, b } = p.top === WALL_HEIGHT && TOP_CORNERS.includes(i) ? CUT_EDGE : FOAM;
          colors.setXYZ(i, r, g, b);
        }
        return block.setAttribute("color", colors);
      }),
  );
  if (blocks.length === 0) return new THREE.BufferGeometry();
  const merged = mergeGeometries(blocks);
  blocks.forEach((block) => block.dispose());
  return merged;
}
