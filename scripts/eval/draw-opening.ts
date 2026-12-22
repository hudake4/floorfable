import type { Pixel, RawPlan } from "../../src/lib/plan/schema.ts";
import { drawLine, INK, PAPER } from "./svg.ts";

type RawWall = RawPlan["walls"][number];
type RawOpening = RawPlan["openings"][number];
type OpeningStyle = { zoom: number; hasHollowWalls: boolean };
type Shift = (pixel: Pixel, by: number) => Pixel;

export function drawOpening(opening: RawOpening, walls: RawWall[], { zoom, hasHollowWalls }: OpeningStyle): string {
  const { kind, start, end } = opening;
  const wall = walls.find((candidate) => liesOn(opening, candidate));
  if (!wall) {
    throw new Error(`A ${kind} in the drawing doesn't lie on any wall.`);
  }
  const halfThickness = wall.thickness / 2;
  const { size, along, shift } = measure(opening);
  const thinLine = { stroke: INK, width: 2 * zoom };

  const parts = [drawLine(start, end, { stroke: PAPER, width: wall.thickness + 2 })];
  if (kind === "window") {
    parts.push(...[-halfThickness, 0, halfThickness].map((by) => drawLine(shift(start, by), shift(end, by), thinLine)));
  } else if (hasHollowWalls) {
    parts.push(
      ...[start, end].map((jamb) => drawLine(shift(jamb, -halfThickness), shift(jamb, halfThickness), thinLine)),
    );
  }
  if (kind === "door") {
    parts.push(drawDoorSwing(opening, shift(start, -size), { size, sweep: along.x > 0.5 ? 1 : 0, zoom }));
  }
  return parts.join("");
}

function measure({ start, end }: RawOpening): { size: number; along: Pixel; shift: Shift } {
  const size = Math.hypot(end.x - start.x, end.y - start.y);
  const along = { x: (end.x - start.x) / size, y: (end.y - start.y) / size };
  const side = Math.abs(along.y) > Math.abs(along.x) ? 1 : -1;
  return {
    size,
    along,
    shift: ({ x, y }, by) => ({ x: x + side * along.y * by, y: y - side * along.x * by }),
  };
}

function drawDoorSwing(
  { start, end }: RawOpening,
  tip: Pixel,
  { size, sweep, zoom }: { size: number; sweep: number; zoom: number },
): string {
  const leaf = drawLine(start, tip, { stroke: INK, width: 3 * zoom });
  const arc = `<path d="M ${tip.x} ${tip.y} A ${size} ${size} 0 0 ${sweep} ${end.x} ${end.y}" fill="none" stroke="${INK}" stroke-width="${1.5 * zoom}"/>`;
  return leaf + arc;
}

function liesOn(opening: RawOpening, { start, end }: RawWall): boolean {
  const length = Math.hypot(end.x - start.x, end.y - start.y);
  return [opening.start, opening.end].every(({ x, y }) => {
    const along = ((x - start.x) * (end.x - start.x) + (y - start.y) * (end.y - start.y)) / length;
    const across = ((x - start.x) * (end.y - start.y) - (y - start.y) * (end.x - start.x)) / length;
    return Math.abs(across) < 1 && along > -1 && along < length + 1;
  });
}
