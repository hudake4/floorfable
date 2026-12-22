import { buildPlan, type Plan } from "../lib/plan/build.ts";
import type { RawPlan, RoomKind } from "../lib/plan/schema.ts";

type Line = [x1: number, z1: number, x2: number, z2: number];
type Layout = {
  outer: Line[];
  inner?: Line[];
  doors?: Line[];
  windows?: Line[];
  rooms: [name: string, kind: RoomKind, ...corners: [x: number, z: number][]][];
};

export const rect = (x1: number, z1: number, x2: number, z2: number): [number, number][] => [[x1, z1], [x2, z1], [x2, z2], [x1, z2]];
/** Walls all the way round a shape. */
export const around = (corners: [number, number][]): Line[] => corners.map((c, i) => [...c, ...corners[(i + 1) % corners.length]!]);

/** Builds a home laid out in metres from its top left corner. Pass false for `marked` to swap which walls are said to be outer and inner. */
export function home(layout: Layout, marked = true): Plan {
  const ends = ([x1, z1, x2, z2]: Line) => ({ start: { x: x1 * 100, y: z1 * 100 }, end: { x: x2 * 100, y: z2 * 100 } });
  const raw: RawPlan = {
    problem: null,
    dimensions: [{ meters: 10, start: { x: 0, y: 0 }, end: { x: 1000, y: 0 } }],
    estimated_width_meters: null,
    walls: [
      ...layout.outer.map((l) => ({ ...ends(l), thickness: 20, exterior: marked })),
      ...(layout.inner ?? []).map((l) => ({ ...ends(l), thickness: 12, exterior: !marked })),
    ],
    openings: [
      ...(layout.doors ?? []).map((l) => ({ kind: "door" as const, ...ends(l) })),
      ...(layout.windows ?? []).map((l) => ({ kind: "window" as const, ...ends(l) })),
    ],
    rooms: layout.rooms.map(([name, kind, ...corners]) => ({ name, kind, corners: corners.map(([x, z]) => ({ x: x * 100, y: z * 100 })) })),
    notes: [],
  };
  return buildPlan(raw);
}

/** Hall and living room side by side, 10 m by 6 m, with a garage on the right. */
export const threeRooms = (doors: Line[], marked = true) =>
  home(
    {
      outer: around(rect(0, 0, 10, 6)),
      inner: [[3, 0, 3, 6], [7, 0, 7, 6]],
      doors: [[3, 2, 3, 2.9], [7, 2, 7, 2.9], ...doors],
      rooms: [["Hall", "hallway", ...rect(0, 0, 3, 6)], ["Living", "living", ...rect(3, 0, 7, 6)], ["Garage", "garage", ...rect(7, 0, 10, 6)]],
    },
    marked,
  );

/**
 * A U-shaped home whose only outside door opens onto a court `gap` metres wide. The door is at the
 * end of the court, or in its side, facing the other wing's own open doorway.
 */
export function courtyard(gap: number, door: "end" | "side" = "end"): Plan {
  const [a, b] = [5 - gap / 2, 5 + gap / 2];
  const wing: [number, number][] = [[b, 4], [10, 4], [10, 8], [b, 8]];
  return home({
    outer: around([[0, 0], [10, 0], [10, 8], [b, 8], [b, 4], [a, 4], [a, 8], [0, 8]]),
    inner: [[b, 4, 10, 4]],
    windows: door === "end" ? [[a, 5, a, 6]] : [],
    doors: door === "end" ? [[4.6, 4, 5.4, 4]] : [[a, 5.5, a, 6.4], [b, 5.5, b, 6.4]],
    rooms: [["Living", "living", [0, 0], [10, 0], [10, 4], [a, 4], [a, 8], [0, 8]], ["Garage", "garage", ...wing]],
  });
}
