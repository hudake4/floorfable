import { footprint } from "../box.ts";
import { boundsOf } from "../geometry.ts";
import type { Room } from "../model.ts";
import { FURNITURE } from "./catalog.ts";
import type { FurnitureType, Piece } from "./catalog.ts";
import { evenSteps } from "./even-steps.ts";
import type { Layout } from "./layout.ts";
import { against, FINGER_WIDTH, pose } from "./poses.ts";
import type { WallFace } from "./wall-faces.ts";

export type Place = { piece: Piece; fromCorner: number; fromMiddle: number };
type Candidate = { piece: Piece; reach: number };

export function placesAlongWalls(layout: Layout, room: Room, type: FurnitureType): Place[] {
  return layout.facesOf(room).flatMap((face) => placesAlong(face, type, (piece) => layout.fits(piece, room)));
}

function placesAlong(face: WallFace, type: FurnitureType, fits: (piece: Piece) => boolean): Place[] {
  const { width } = FURNITURE[type];
  const first = face.from + FINGER_WIDTH + width / 2;
  const last = face.to - FINGER_WIDTH - width / 2;
  const stretches: Candidate[][] = [[]];
  for (const reach of evenSteps(first, last)) {
    const piece = against(face, reach, type);
    if (fits(piece)) {
      stretches.at(-1)?.push({ piece, reach });
    } else {
      stretches.push([]);
    }
  }
  return stretches.flatMap((stretch) => {
    const middle = ((stretch[0]?.reach ?? 0) + (stretch.at(-1)?.reach ?? 0)) / 2;
    return stretch.map(({ piece, reach }) => ({
      piece,
      fromCorner: Math.min(reach - first, last - reach),
      fromMiddle: Math.abs(reach - middle),
    }));
  });
}

export function placesOnOpenFloor(layout: Layout, room: Room, type: FurnitureType, space: number): Piece[] {
  const [longest] = layout.facesOf(room).toSorted((first, second) => second.to - second.from - (first.to - first.from));
  if (!longest) {
    return [];
  }
  const square = Math.atan2(longest.inward.x, longest.inward.z);
  const [straight = [], turned = []] = [square, square + Math.PI / 2].map((angle) =>
    gridOfPieces(room, type, angle).filter((piece) => layout.fits(piece, room) && hasSpaceAround(layout, piece, space)),
  );
  return turned.length > straight.length ? turned : straight;
}

function gridOfPieces({ corners }: Room, type: FurnitureType, angle: number): Piece[] {
  const { left, right, top, bottom } = boundsOf(corners);
  return evenSteps(left, right).flatMap((x) => evenSteps(top, bottom).map((z) => pose(type, { x, z }, angle)));
}

function hasSpaceAround(layout: Layout, piece: Piece, space: number): boolean {
  const box = footprint(piece);
  return layout.isFree({ ...box, width: box.width + space * 2, depth: box.depth + space * 2 });
}
