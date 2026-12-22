import { cornersOf, distanceToBox } from "../box.ts";
import type { Box } from "../box.ts";
import { boundsOf, isInside } from "../geometry.ts";
import type { Bounds, Spot } from "../geometry.ts";

type Visit = (square: number, middle: Spot) => void;

export const SQUARE = 0.1;
const MARGIN = 0.5;

export class FloorGrid {
  readonly count: number;
  private readonly left: number;
  private readonly top: number;
  private readonly columns: number;
  private readonly rows: number;

  constructor(spots: Spot[]) {
    const { left, right, top, bottom } = boundsOf(spots);
    this.left = left - MARGIN;
    this.top = top - MARGIN;
    this.columns = Math.ceil((right + MARGIN - this.left) / SQUARE);
    this.rows = Math.ceil((bottom + MARGIN - this.top) / SQUARE);
    this.count = this.columns * this.rows;
  }

  squareAt({ x, z }: Spot): number | null {
    const column = Math.floor((x - this.left) / SQUARE);
    const row = Math.floor((z - this.top) / SQUARE);
    const isOnGrid = column >= 0 && row >= 0 && column < this.columns && row < this.rows;
    return isOnGrid ? row * this.columns + column : null;
  }

  neighborsOf(square: number): number[] {
    return [square - 1, square + 1, square - this.columns, square + this.columns];
  }

  visitRoom(corners: Spot[], visit: Visit): void {
    this.visitWithin(boundsOf(corners), (square, middle) => {
      if (isInside(middle, corners)) {
        visit(square, middle);
      }
    });
  }

  visitNear(box: Box, reach: number, visit: Visit): void {
    const { left, right, top, bottom } = boundsOf(cornersOf(box));
    const around = { left: left - reach, right: right + reach, top: top - reach, bottom: bottom + reach };
    this.visitWithin(around, (square, middle) => {
      if (distanceToBox(middle, box) < reach) {
        visit(square, middle);
      }
    });
  }

  visitWithin({ left, right, top, bottom }: Bounds, visit: Visit): void {
    const lastRow = lastWithin(bottom - this.top, this.rows);
    const lastColumn = lastWithin(right - this.left, this.columns);
    for (let row = firstWithin(top - this.top); row <= lastRow; row++) {
      for (let column = firstWithin(left - this.left); column <= lastColumn; column++) {
        const middle = { x: this.left + (column + 0.5) * SQUARE, z: this.top + (row + 0.5) * SQUARE };
        visit(row * this.columns + column, middle);
      }
    }
  }
}

function firstWithin(offset: number): number {
  return Math.max(1, Math.ceil(offset / SQUARE - 0.5));
}

function lastWithin(offset: number, count: number): number {
  return Math.min(count - 2, Math.floor(offset / SQUARE - 0.5));
}
