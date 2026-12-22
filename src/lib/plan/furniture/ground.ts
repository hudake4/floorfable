import { distanceToBox, isNear } from "../box.ts";
import type { Box } from "../box.ts";
import type { Spot } from "../geometry.ts";
import type { Plan, Room } from "../model.ts";
import { barrierBox, BODY_RADIUS, findBarriers } from "../walk.ts";
import { edgeAround } from "./edge-around.ts";
import { FloorGrid, SQUARE } from "./floor-grid.ts";
import { OpenFloor } from "./open-floor.ts";
import { Outdoors } from "./outdoors.ts";
import { Runs } from "./runs.ts";
import { findTightSpots } from "./tight-spots.ts";
import { undoAll } from "./undo.ts";
import type { Undo } from "./undo.ts";

type NarrowGap = [wall: Box, other: Box];

export const PASSING_ROOM = BODY_RADIUS + 0.07;
export const NARROWEST_WAY = 0.25;
const NARROW_GAP_CLEARANCE = 0.55;
const CLEAR_STEP = BODY_RADIUS + SQUARE / 2;

export class Ground {
  private readonly floor: OpenFloor;
  private readonly stretchesOfRooms: number[][];
  private readonly tightSpots: Spot[];
  private readonly narrowGaps: NarrowGap[];
  private readonly runs: Runs[];

  constructor(plan: Plan) {
    const outline = plan.walls.flatMap(({ start, end }) => [start, end]);
    const grid = new FloorGrid([...outline, ...plan.rooms.flatMap(({ corners }) => corners)]);
    const outdoors = new Outdoors(plan, grid);
    const walls = findBarriers(plan).map((barrier) => barrierBox(barrier));

    this.narrowGaps = findNarrowGaps(walls);
    this.runs = [
      new Runs(walls, BODY_RADIUS, null),
      new Runs(walls, BODY_RADIUS, outdoors),
      new Runs(walls, PASSING_ROOM, outdoors),
    ];
    this.floor = new OpenFloor(grid, outdoors.squares);
    this.floor.cover(walls, CLEAR_STEP);

    const numbers = this.floor.numberStretches();
    const stretchesByRoom = plan.rooms.map((room) => splitIntoStretches(room, grid, numbers));
    this.stretchesOfRooms = stretchesByRoom.flat();
    this.tightSpots = plan.rooms
      .filter((_, index) => stretchesByRoom[index]?.length === 0)
      .flatMap(({ corners }) => findTightSpots(corners, walls));
  }

  tryToPlace(boxes: Box[]): boolean {
    const steps = [this.floor.cover(boxes, PASSING_ROOM)];
    const leavesFloorEverywhere = this.stretchesOfRooms.every((stretch) =>
      stretch.some((square) => this.floor.isOpen(square)),
    );
    const isPlaced = leavesFloorEverywhere && boxes.every((box) => this.tryToStand(box, steps));
    if (!isPlaced) {
      undoAll(steps);
    }
    return isPlaced;
  }

  private tryToStand(box: Box, steps: Undo[]): boolean {
    if (this.narrowGaps.some((walls) => walls.every((wall) => isNear(box, wall, NARROW_GAP_CLEARANCE)))) {
      return false;
    }
    if (this.tightSpots.some((spot) => distanceToBox(spot, box) < PASSING_ROOM)) {
      return false;
    }
    const edge = edgeAround(box, PASSING_ROOM);
    if (this.runs.some((runs) => runs.wouldCutOff(box, PASSING_ROOM, edge))) {
      return false;
    }
    steps.push(...this.runs.map((runs) => runs.add(box, PASSING_ROOM)));
    return true;
  }
}

function findNarrowGaps(walls: Box[]): NarrowGap[] {
  return walls.flatMap((wall, index) =>
    walls
      .slice(index + 1)
      .filter((other) => isNear(wall, other, PASSING_ROOM * 2) && !isNear(wall, other, NARROWEST_WAY))
      .map((other): NarrowGap => [wall, other]),
  );
}

function splitIntoStretches({ corners }: Room, grid: FloorGrid, numbers: Uint16Array): number[][] {
  const stretches = new Map<number, number[]>();
  grid.visitRoom(corners, (square) => {
    const number = numbers[square] ?? 0;
    if (number > 0) {
      const squares = stretches.get(number) ?? [];
      squares.push(square);
      stretches.set(number, squares);
    }
  });
  return [...stretches.values()];
}
