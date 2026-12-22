import { wallBox } from "../box.ts";
import type { Box } from "../box.ts";
import type { Spot } from "../geometry.ts";
import type { Plan } from "../model.ts";
import { findRoof } from "../roof.ts";
import { SQUARE } from "./floor-grid.ts";
import type { FloorGrid } from "./floor-grid.ts";

const HALF_DIAGONAL = SQUARE * 0.71;

export class Outdoors {
  readonly squares: Uint8Array;
  private readonly grid: FloorGrid;

  constructor(plan: Plan, grid: FloorGrid) {
    this.grid = grid;
    this.squares = findOutdoors(plan, grid);
  }

  covers(spot: Spot): boolean {
    const square = this.grid.squareAt(spot);
    return square === null || this.squares[square] === 1;
  }

  isNear(box: Box, reach: number): boolean {
    let isFound = false;
    this.grid.visitNear(box, reach + HALF_DIAGONAL, (square) => {
      isFound ||= this.squares[square] === 1;
    });
    return isFound;
  }
}

function findOutdoors(plan: Plan, grid: FloorGrid): Uint8Array {
  const outdoors = new Uint8Array(grid.count).fill(1);
  const markIndoors = (square: number): void => {
    outdoors[square] = 0;
  };
  for (const { x, z, width, depth } of findRoof(plan)) {
    grid.visitWithin({ left: x, right: x + width, top: z, bottom: z + depth }, markIndoors);
  }
  for (const { corners } of plan.rooms) {
    grid.visitRoom(corners, markIndoors);
  }
  for (const wall of plan.walls) {
    grid.visitNear(wallBox(wall), SQUARE, markIndoors);
  }
  return outdoors;
}
