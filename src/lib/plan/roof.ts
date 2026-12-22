import { distanceToWall, isInside, type Plan } from "./build.ts";

export type Slab = { x: number; z: number; width: number; depth: number };

const CELL = 0.1;

/**
 * The area under the roof, as rectangles. Rooms alone would leave holes over stairs and
 * cupboards nobody named, so this takes everything the outside walls enclose.
 */
export function findRoof(plan: Plan): Slab[] {
  const spots = plan.walls.flatMap((w) => [w.start, w.end]);
  const left = Math.min(...spots.map((s) => s.x)) - CELL * 5;
  const top = Math.min(...spots.map((s) => s.z)) - CELL * 5;
  const columns = Math.ceil((Math.max(...spots.map((s) => s.x)) - left) / CELL) + 5;
  const rows = Math.ceil((Math.max(...spots.map((s) => s.z)) - top) / CELL) + 5;
  const center = (column: number, row: number) => ({ x: left + (column + 0.5) * CELL, z: top + (row + 0.5) * CELL });

  // Doors and windows count as wall here, so only gaps in the reading itself let the outside in.
  const solid = new Uint8Array(columns * rows);
  for (const wall of plan.walls) {
    const reach = Math.max(wall.thickness / 2, CELL * 0.75);
    const column = (x: number) => Math.floor((x - left) / CELL);
    const row = (z: number) => Math.floor((z - top) / CELL);
    for (let r = row(Math.min(wall.start.z, wall.end.z) - reach); r <= row(Math.max(wall.start.z, wall.end.z) + reach); r++) {
      for (let c = column(Math.min(wall.start.x, wall.end.x) - reach); c <= column(Math.max(wall.start.x, wall.end.x) + reach); c++) {
        if (r >= 0 && c >= 0 && r < rows && c < columns && distanceToWall(center(c, r), wall) <= reach) solid[r * columns + c] = 1;
      }
    }
  }

  // Flood in from a corner; whatever stays dry is indoors.
  const outside = new Uint8Array(columns * rows);
  const queue = [0];
  outside[0] = 1;
  while (queue.length > 0) {
    const cell = queue.pop()!;
    const c = cell % columns;
    const near = [cell - columns, cell + columns, ...(c > 0 ? [cell - 1] : []), ...(c < columns - 1 ? [cell + 1] : [])];
    for (const next of near) {
      if (next < 0 || next >= outside.length || outside[next] || solid[next]) continue;
      outside[next] = 1;
      queue.push(next);
    }
  }

  const open = plan.rooms.filter((r) => r.kind === "outdoor");
  const indoor = plan.rooms.filter((r) => r.kind !== "outdoor");
  const covered = (c: number, r: number) => {
    const at = center(c, r);
    if (open.some((room) => isInside(at, room.corners))) return false;
    if (indoor.some((room) => isInside(at, room.corners))) return true;
    // Stop short of the walls' outer faces. Any overhang would shade them like eaves the home may not have.
    for (const [x, z] of [[c, r], [c - 1, r], [c + 1, r], [c, r - 1], [c, r + 1]] as const) {
      if (x < 0 || z < 0 || x >= columns || z >= rows || outside[z * columns + x]) return false;
    }
    return true;
  };

  // Join cells into runs along each row, and equal runs on neighbouring rows into one slab.
  const slabs: Slab[] = [];
  let above = new Map<string, Slab>();
  for (let r = 0; r < rows; r++) {
    const here = new Map<string, Slab>();
    for (let c = 0; c < columns; c++) {
      if (!covered(c, r)) continue;
      const from = c;
      while (c < columns && covered(c, r)) c++;
      const key = `${from}-${c}`;
      const slab = above.get(key) ?? { x: left + from * CELL, z: top + r * CELL, width: (c - from) * CELL, depth: 0 };
      if (slab.depth === 0) slabs.push(slab);
      slab.depth += CELL;
      here.set(key, slab);
    }
    above = here;
  }
  return slabs;
}
