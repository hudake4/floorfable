import type { Box } from "../box.ts";
import type { FloorGrid } from "./floor-grid.ts";
import type { Undo } from "./undo.ts";

export class OpenFloor {
  private readonly grid: FloorGrid;
  private readonly timesCovered: Uint8Array;

  constructor(grid: FloorGrid, outdoors: Uint8Array) {
    this.grid = grid;
    this.timesCovered = new Uint8Array(outdoors);
  }

  isOpen(square: number): boolean {
    return this.timesCovered[square] === 0;
  }

  cover(boxes: Box[], reach: number): Undo {
    const covered: number[] = [];
    for (const box of boxes) {
      this.grid.visitNear(box, reach, (square) => {
        this.change(square, 1);
        covered.push(square);
      });
    }
    return () => {
      for (const square of covered) {
        this.change(square, -1);
      }
    };
  }

  numberStretches(): Uint16Array {
    const numbers = new Uint16Array(this.timesCovered.length);
    let stretch = 0;
    for (let square = 0; square < numbers.length; square++) {
      if (this.isOpen(square) && numbers[square] === 0) {
        stretch += 1;
        this.fillStretch(numbers, square, stretch);
      }
    }
    return numbers;
  }

  private fillStretch(numbers: Uint16Array, first: number, stretch: number): void {
    numbers[first] = stretch;
    const reached = [first];
    for (const square of reached) {
      for (const next of this.grid.neighborsOf(square)) {
        if (this.isOpen(next) && numbers[next] === 0) {
          numbers[next] = stretch;
          reached.push(next);
        }
      }
    }
  }

  private change(square: number, by: number): void {
    this.timesCovered[square] = (this.timesCovered[square] ?? 0) + by;
  }
}
