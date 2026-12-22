import { boundsOf, isInside } from "./geometry.ts";
import type { Spot } from "./geometry.ts";
import type { Plan, Room, Wall } from "./model.ts";
import { distanceToWall } from "./walls.ts";

export type Slab = { x: number; z: number; width: number; depth: number };

type Grid = { left: number; top: number; columns: number; rows: number };
type Cell = { column: number; row: number };
type IsCovered = (cell: Cell) => boolean;

const CELL = 0.1;
const PADDING_CELLS = 5;

export function findRoof(plan: Plan): Slab[] {
  const grid = makeGrid(plan);
  const outside = floodFromCorner(grid, markWalls(grid, plan.walls));
  const outdoorRooms = plan.rooms.filter(({ kind }) => kind === "outdoor");
  const indoorRooms = plan.rooms.filter(({ kind }) => kind !== "outdoor");
  return mergeIntoSlabs(grid, (cell) => {
    const center = centerOf(grid, cell);
    if (isInAnyRoom(center, outdoorRooms)) {
      return false;
    }
    return isInAnyRoom(center, indoorRooms) || isWellInside(grid, outside, cell);
  });
}

function makeGrid(plan: Plan): Grid {
  const bounds = boundsOf(plan.walls.flatMap(({ start, end }) => [start, end]));
  const left = bounds.left - CELL * PADDING_CELLS;
  const top = bounds.top - CELL * PADDING_CELLS;
  return {
    left,
    top,
    columns: Math.ceil((bounds.right - left) / CELL) + PADDING_CELLS,
    rows: Math.ceil((bounds.bottom - top) / CELL) + PADDING_CELLS,
  };
}

function centerOf(grid: Grid, { column, row }: Cell): Spot {
  return { x: grid.left + (column + 0.5) * CELL, z: grid.top + (row + 0.5) * CELL };
}

function isInAnyRoom(spot: Spot, rooms: Room[]): boolean {
  return rooms.some(({ corners }) => isInside(spot, corners));
}

function isOnGrid({ columns, rows }: Grid, { column, row }: Cell): boolean {
  return row >= 0 && column >= 0 && row < rows && column < columns;
}

function isWellInside(grid: Grid, outside: Uint8Array, { column, row }: Cell): boolean {
  const cellAndNeighbours = [
    { column, row },
    { column: column - 1, row },
    { column: column + 1, row },
    { column, row: row - 1 },
    { column, row: row + 1 },
  ];
  return cellAndNeighbours.every(
    (cell) => isOnGrid(grid, cell) && outside[cell.row * grid.columns + cell.column] === 0,
  );
}

function markWalls(grid: Grid, walls: Wall[]): Uint8Array {
  const solid = new Uint8Array(grid.columns * grid.rows);
  for (const wall of walls) {
    const reach = Math.max(wall.thickness / 2, CELL * 0.75);
    for (const cell of cellsAround(grid, wall, reach)) {
      if (distanceToWall(centerOf(grid, cell), wall) <= reach) {
        solid[cell.row * grid.columns + cell.column] = 1;
      }
    }
  }
  return solid;
}

function cellsAround(grid: Grid, wall: Wall, reach: number): Cell[] {
  const bounds = boundsOf([wall.start, wall.end]);
  const firstColumn = Math.floor((bounds.left - reach - grid.left) / CELL);
  const lastColumn = Math.floor((bounds.right + reach - grid.left) / CELL);
  const firstRow = Math.floor((bounds.top - reach - grid.top) / CELL);
  const lastRow = Math.floor((bounds.bottom + reach - grid.top) / CELL);
  const cells: Cell[] = [];
  for (let row = firstRow; row <= lastRow; row++) {
    for (let column = firstColumn; column <= lastColumn; column++) {
      cells.push({ column, row });
    }
  }
  return cells.filter((cell) => isOnGrid(grid, cell));
}

function floodFromCorner(grid: Grid, solid: Uint8Array): Uint8Array {
  const outside = new Uint8Array(solid.length);
  outside[0] = 1;
  const queue = [0];
  for (let cell = queue.pop(); cell !== undefined; cell = queue.pop()) {
    for (const next of neighboursOf(grid, cell)) {
      if (outside[next] === 0 && solid[next] === 0) {
        outside[next] = 1;
        queue.push(next);
      }
    }
  }
  return outside;
}

function neighboursOf({ columns, rows }: Grid, cell: number): number[] {
  const column = cell % columns;
  const neighbours = [cell - columns, cell + columns];
  if (column > 0) {
    neighbours.push(cell - 1);
  }
  if (column < columns - 1) {
    neighbours.push(cell + 1);
  }
  return neighbours.filter((next) => next >= 0 && next < columns * rows);
}

function mergeIntoSlabs(grid: Grid, isCovered: IsCovered): Slab[] {
  const slabs: Slab[] = [];
  let slabsAbove = new Map<string, Slab>();
  for (let row = 0; row < grid.rows; row++) {
    const slabsHere = new Map<string, Slab>();
    for (const { from, to } of coveredRuns(grid, row, isCovered)) {
      const key = `${from}-${to}`;
      const above = slabsAbove.get(key);
      const slab = above ?? {
        x: grid.left + from * CELL,
        z: grid.top + row * CELL,
        width: (to - from) * CELL,
        depth: 0,
      };
      if (!above) {
        slabs.push(slab);
      }
      slab.depth += CELL;
      slabsHere.set(key, slab);
    }
    slabsAbove = slabsHere;
  }
  return slabs;
}

function coveredRuns(grid: Grid, row: number, isCovered: IsCovered): { from: number; to: number }[] {
  const runs: { from: number; to: number }[] = [];
  let from: number | null = null;
  for (let column = 0; column <= grid.columns; column++) {
    const covered = column < grid.columns && isCovered({ column, row });
    if (covered) {
      from ??= column;
    } else if (from !== null) {
      runs.push({ from, to: column });
      from = null;
    }
  }
  return runs;
}
