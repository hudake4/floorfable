import { cornersOf } from "../box.ts";
import type { Box } from "../box.ts";
import { distance, spotBetween } from "../geometry.ts";
import type { Spot } from "../geometry.ts";

const EDGE_STEP = 0.025;

export function edgeAround(box: Box, reach: number): Spot[] {
  const bends = bendsAround(box, reach);
  return bends.flatMap((from, index) => {
    const to = bends[(index + 1) % bends.length] ?? from;
    const count = Math.ceil(distance(from, to) / EDGE_STEP);
    return Array.from({ length: count }, (_, step) => spotBetween(from, to, step / count));
  });
}

function bendsAround(box: Box, reach: number): Spot[] {
  const { along } = box;
  const turns = Math.ceil((reach * Math.PI) / 2 / EDGE_STEP);
  return cornersOf(box).flatMap((corner, index) =>
    Array.from({ length: turns + 1 }, (_, turn) => {
      const angle = Math.PI + ((index + turn / turns) * Math.PI) / 2;
      const cos = Math.cos(angle) * reach;
      const sin = Math.sin(angle) * reach;
      return { x: corner.x + along.x * cos - along.z * sin, z: corner.z + along.z * cos + along.x * sin };
    }),
  );
}
