import { BoxGeometry, BufferAttribute, BufferGeometry, Color } from "three";
import { mergeGeometries } from "three/addons/utils/BufferGeometryUtils.js";

import type { Wall } from "../../lib/plan/model.ts";
import { pointOnWall, WALL_HEIGHT, wallPieces } from "../../lib/plan/walls.ts";
import type { WallPiece } from "../../lib/plan/walls.ts";
import { CUT_EDGE, FOAM } from "./stage-colors.ts";

type Placement = { position: [x: number, y: number, z: number]; angle: number };

const FOAM_COLOR = new Color(FOAM);
const CUT_EDGE_COLOR = new Color(CUT_EDGE);
const BOX_TOP_CORNERS = new Set([8, 9, 10, 11]);

export function placePiece(wall: Wall, { from, to, bottom, top }: WallPiece): Placement {
  const { x, z } = pointOnWall(wall, (from + to) / 2);
  return {
    position: [x, (bottom + top) / 2, z],
    angle: -Math.atan2(wall.end.z - wall.start.z, wall.end.x - wall.start.x),
  };
}

export function solidWalls(walls: Wall[]): BufferGeometry {
  const blocks = walls.flatMap((wall) =>
    wallPieces(wall)
      .filter(({ material }) => material === "wall")
      .map((piece) => solidBlock(wall, piece)),
  );
  if (blocks.length === 0) {
    return new BufferGeometry();
  }
  const merged = mergeGeometries(blocks);
  for (const block of blocks) {
    block.dispose();
  }
  return layInMeters(merged);
}

function layInMeters(shape: BufferGeometry): BufferGeometry {
  const position = shape.getAttribute("position");
  const normal = shape.getAttribute("normal");
  const uv = shape.getAttribute("uv");
  for (let corner = 0; corner < position.count; corner++) {
    const x = position.getX(corner);
    const z = position.getZ(corner);
    const up = normal.getY(corner);
    const liesFlat = Math.abs(up) > 0.5;
    if (liesFlat) {
      uv.setXY(corner, x, up > 0 ? -z : z);
    } else {
      uv.setXY(corner, x * normal.getZ(corner) - z * normal.getX(corner), position.getY(corner));
    }
  }
  return shape;
}

function solidBlock(wall: Wall, piece: WallPiece): BufferGeometry {
  const { position, angle } = placePiece(wall, piece);
  const block = new BoxGeometry(piece.to - piece.from, piece.top - piece.bottom, wall.thickness)
    .rotateY(angle)
    .translate(...position);
  const isCutOpenAtTop = piece.top === WALL_HEIGHT;
  return block.setAttribute("color", blockColors(block.getAttribute("position").count, isCutOpenAtTop));
}

function blockColors(corners: number, isCutOpenAtTop: boolean): BufferAttribute {
  const colors = new BufferAttribute(new Float32Array(corners * 3), 3);
  for (let corner = 0; corner < corners; corner++) {
    const { r: red, g: green, b: blue } = isCutOpenAtTop && BOX_TOP_CORNERS.has(corner) ? CUT_EDGE_COLOR : FOAM_COLOR;
    colors.setXYZ(corner, red, green, blue);
  }
  return colors;
}
