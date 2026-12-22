import { footprint, isBoxInside, overlaps, wallBox } from "../box.ts";
import type { Box } from "../box.ts";
import { distance, middleOf } from "../geometry.ts";
import type { Spot } from "../geometry.ts";
import type { Plan, Room } from "../model.ts";
import type { Piece } from "./catalog.ts";
import { Ground } from "./ground.ts";
import { mayShareSpace, spaceToUse } from "./space-to-use.ts";
import { findWallFaces } from "./wall-faces.ts";
import type { WallFace } from "./wall-faces.ts";
import { waysThrough } from "./ways-through.ts";

type Placed = { piece: Piece; box: Box; space: Box | null };

export const DOOR_CLEARANCE = 0.8;
export const TALL = 1;
const WINDOW_CLEARANCE = 0.4;
const FAR_FROM_DOORS = 4;
const SIGHT_WIDTH = 0.1;

export class Layout {
  private readonly placed: Placed[] = [];
  private readonly walls: Box[];
  private readonly doors: Box[];
  private readonly windows: Box[];
  private readonly ground: Ground;
  private readonly facesByRoom = new Map<Room, WallFace[]>();

  constructor(plan: Plan) {
    this.walls = plan.walls.map((wall) => wallBox(wall));
    this.doors = waysThrough(plan).map((way) => ({ ...way, depth: way.depth + DOOR_CLEARANCE * 2 }));
    this.windows = plan.walls.flatMap((wall) =>
      wall.openings.filter(({ kind }) => kind === "window").map((opening) => wallBox(wall, opening, WINDOW_CLEARANCE)),
    );
    this.ground = new Ground(plan);
  }

  get pieces(): Piece[] {
    return this.placed.map(({ piece }) => piece);
  }

  tryToPlace(pieces: Piece[]): boolean {
    const boxes = pieces.map((piece) => footprint(piece));
    if (!this.ground.tryToPlace(boxes)) {
      return false;
    }
    this.placed.push(...pieces.map((piece) => ({ piece, box: footprint(piece), space: spaceToUse(piece) })));
    return true;
  }

  fits(piece: Piece, room: Room): boolean {
    const box = footprint(piece);
    const isInTheWay = (): boolean => this.doors.some((door) => overlaps(box, door)) || !this.isFree(box);
    if (!isBoxInside(box, room.corners) || isInTheWay() || (piece.height > TALL && this.isUnderWindow(piece))) {
      return false;
    }
    const space = spaceToUse(piece);
    return (space === null || this.isFree(space, piece)) && !this.isInSpaceOfOthers(piece, box);
  }

  isFree(box: Box, owner?: Piece): boolean {
    const isShared = (other: Piece): boolean => owner !== undefined && mayShareSpace(other, owner);
    return (
      !this.walls.some((wall) => overlaps(box, wall)) &&
      !this.placed.some((other) => overlaps(box, other.box) && !isShared(other.piece))
    );
  }

  isUnderWindow(piece: Piece): boolean {
    const box = footprint(piece);
    return this.windows.some((window) => overlaps(box, window));
  }

  awayFromDoors({ at }: Piece): number {
    return Math.min(FAR_FROM_DOORS, ...this.doors.map((door) => distance(door.at, at)));
  }

  canSee(start: Spot, end: Spot): boolean {
    const length = distance(start, end);
    const along = { x: (end.x - start.x) / length, z: (end.z - start.z) / length };
    const sight = { at: middleOf({ start, end }), along, width: length, depth: SIGHT_WIDTH };
    return !this.walls.some((wall) => overlaps(sight, wall));
  }

  facesOf(room: Room): WallFace[] {
    const known = this.facesByRoom.get(room);
    if (known) {
      return known;
    }
    const faces = findWallFaces(room, this.walls);
    this.facesByRoom.set(room, faces);
    return faces;
  }

  private isInSpaceOfOthers(piece: Piece, box: Box): boolean {
    return this.placed.some(
      (other) => other.space !== null && overlaps(box, other.space) && !mayShareSpace(piece, other.piece),
    );
  }
}
