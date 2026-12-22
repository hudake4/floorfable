export type Undo = () => void;

export function undoAll(steps: Undo[]): void {
  for (const undo of steps.toReversed()) {
    undo();
  }
}
