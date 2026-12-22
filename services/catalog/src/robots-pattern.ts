import { itemAt } from "./item-at.ts";

export function matchesPattern(pattern: string, path: string): boolean {
  const isAnchored = pattern.endsWith("$");
  const pieces = (isAnchored ? pattern.slice(0, -1) : pattern).split("*");
  const first = itemAt(pieces, 0);
  if (!path.startsWith(first)) {
    return false;
  }
  if (pieces.length === 1) {
    return !isAnchored || path.length === first.length;
  }
  const middle = pieces.slice(1, isAnchored ? -1 : undefined);
  const reached = endOfPieces(middle, path, first.length);
  if (reached === null) {
    return false;
  }
  const last = isAnchored ? itemAt(pieces, -1) : "";
  return path.length - last.length >= reached && path.endsWith(last);
}

function endOfPieces(pieces: readonly string[], path: string, start: number): number | null {
  let position = start;
  for (const piece of pieces) {
    const found = path.indexOf(piece, position);
    if (found === -1) {
      return null;
    }
    position = found + piece.length;
  }
  return position;
}
