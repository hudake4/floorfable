import type { Room } from "../model.ts";
import { FURNITURE } from "./catalog.ts";
import type { FurnitureType, Piece } from "./catalog.ts";
import { evenSteps } from "./even-steps.ts";
import type { Layout } from "./layout.ts";
import { against, FINGER_WIDTH } from "./poses.ts";
import type { Side } from "./poses.ts";
import type { WallFace } from "./wall-faces.ts";

export type Row = { pieces: Piece[]; fromCorner: { first: number; last: number } };
type RowStart = { start: number; order: Side };
type FindStarts = (first: number, last: number) => RowStart[];

const HAIR_WIDTH = 0.001;

export function rowsAlongWalls(layout: Layout, room: Room, types: FurnitureType[]): Row[] {
  return findRows(layout, room, types, { inset: 0, findStarts: startAnywhere });
}

export function rowsRoundCorner(layout: Layout, room: Room, types: FurnitureType[]): Row[] {
  return findRows(layout, room, types, {
    inset: FURNITURE.counter.depth + FINGER_WIDTH,
    findStarts: startAtEitherEnd,
  });
}

function startAnywhere(first: number, last: number): RowStart[] {
  return evenSteps(first, last).flatMap((start): RowStart[] => [
    { start, order: 1 },
    { start, order: -1 },
  ]);
}

function startAtEitherEnd(first: number, last: number): RowStart[] {
  return [first, last].map((start) => ({ start, order: start === first ? 1 : -1 }));
}

function findRows(
  layout: Layout,
  room: Room,
  types: FurnitureType[],
  { inset, findStarts }: { inset: number; findStarts: FindStarts },
): Row[] {
  const fits = (piece: Piece): boolean => layout.fits(piece, room);
  return layout
    .facesOf(room)
    .map((face) => ({ ...face, from: face.from + FINGER_WIDTH + inset, to: face.to - FINGER_WIDTH - inset }))
    .flatMap((face) => rowsAlong(face, types, findStarts, fits));
}

function rowsAlong(
  face: WallFace,
  types: FurnitureType[],
  findStarts: FindStarts,
  fits: (piece: Piece) => boolean,
): Row[] {
  const length = types.reduce((sum, type) => sum + FURNITURE[type].width + HAIR_WIDTH, 0);
  const first = face.from;
  const last = face.to - length;
  if (last < first) {
    return [];
  }
  return findStarts(first, last).flatMap(({ start, order }) => {
    const pieces = lineUp(face, types, { start: order === 1 ? start : start + length, order }, fits);
    const atStart = start - first;
    const atEnd = last - start;
    const fromCorner = order === 1 ? { first: atStart, last: atEnd } : { first: atEnd, last: atStart };
    return pieces.length === types.length ? [{ pieces, fromCorner }] : [];
  });
}

function lineUp(
  face: WallFace,
  types: FurnitureType[],
  { start, order }: RowStart,
  fits: (piece: Piece) => boolean,
): Piece[] {
  let reach = start;
  const pieces: Piece[] = [];
  for (const type of types) {
    const { width } = FURNITURE[type];
    const piece = against(face, reach + (order * width) / 2, type);
    if (!fits(piece)) {
      return pieces;
    }
    pieces.push(piece);
    reach += order * (width + HAIR_WIDTH);
  }
  return pieces;
}
