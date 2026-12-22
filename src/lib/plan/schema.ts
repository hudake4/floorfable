import { z } from "zod";

export const ROOM_KINDS = [
  "living",
  "dining",
  "kitchen",
  "bedroom",
  "bathroom",
  "hallway",
  "closet",
  "laundry",
  "office",
  "garage",
  "outdoor",
  "other",
] as const;

export type RoomKind = (typeof ROOM_KINDS)[number];
export type Pixel = { x: number; y: number };

/**
 * A floor plan as read from a picture. All positions are pixels in that picture,
 * with the origin at the top left. Turning this into metres and solid walls is
 * build.ts's job.
 */
export type RawPlan = {
  /** Why the picture can't be used, or null if it's a floor plan. */
  problem: string | null;
  /** Printed measurements and what each one spans. */
  dimensions: { meters: number; start: Pixel; end: Pixel }[];
  /** Claude's guess at the overall width, used only when nothing is printed. */
  estimated_width_meters: number | null;
  walls: { start: Pixel; end: Pixel; thickness: number; exterior: boolean }[];
  openings: { kind: "door" | "window" | "passage"; start: Pixel; end: Pixel }[];
  rooms: { name: string; kind: RoomKind; corners: Pixel[] }[];
  notes: string[];
};

/**
 * What Claude is asked to write. Most of the price of a reading is the length of
 * this reply, so it uses bare lists of numbers where RawPlan has named fields.
 */
const line = z.array(z.number());

export const replySchema = z.object({
  problem: z
    .string()
    .nullable()
    .describe("null for a floor plan. Otherwise one plain sentence saying what the picture shows, with every list left empty."),
  measurements: z.array(z.object({ meters: z.number(), line: line.describe("[x1, y1, x2, y2]") })),
  guessed_width: z.number().nullable().describe("Overall width in metres, only if measurements is empty. Otherwise null."),
  outer_walls: z.array(line).describe("Each [x1, y1, x2, y2, thickness]"),
  inner_walls: z.array(line).describe("Each [x1, y1, x2, y2, thickness]"),
  doors: z.array(line).describe("Each [x1, y1, x2, y2]"),
  windows: z.array(line).describe("Each [x1, y1, x2, y2]"),
  passages: z.array(line).describe("Each [x1, y1, x2, y2]"),
  rooms: z.array(
    z.object({ name: z.string(), kind: z.enum(ROOM_KINDS), outline: line.describe("[x1, y1, x2, y2, x3, y3, ...]") }),
  ),
  notes: z.array(z.string()),
});

export type Reply = z.infer<typeof replySchema>;

/** Checks a RawPlan that comes back from outside, such as a saved Fable. The limits are generous; they only stop nonsense and huge uploads. */
const coordinate = z.number().min(-1e6).max(1e6);
const pixel = z.object({ x: coordinate, y: coordinate });
const metres = z.number().min(0).max(1e5);

export const rawPlanSchema: z.ZodType<RawPlan> = z.object({
  problem: z.string().max(1000).nullable(),
  dimensions: z.array(z.object({ meters: metres, start: pixel, end: pixel })).max(500),
  estimated_width_meters: metres.nullable(),
  walls: z.array(z.object({ start: pixel, end: pixel, thickness: coordinate, exterior: z.boolean() })).max(5000),
  openings: z.array(z.object({ kind: z.enum(["door", "window", "passage"]), start: pixel, end: pixel })).max(5000),
  rooms: z.array(z.object({ name: z.string().max(200), kind: z.enum(ROOM_KINDS), corners: z.array(pixel).max(500) })).max(500),
  notes: z.array(z.string().max(1000)).max(200),
});

/**
 * Unpacks Claude's reply. `offset` is where the picture Claude saw sits inside
 * the full picture. Lines with missing numbers are dropped.
 */
export function unpackReply(reply: Reply, offset: Pixel): RawPlan {
  const points = (numbers: number[]): Pixel[] => {
    const found: Pixel[] = [];
    for (let i = 0; i + 1 < numbers.length; i += 2) found.push({ x: numbers[i]! + offset.x, y: numbers[i + 1]! + offset.y });
    return found;
  };
  const ends = (numbers: number[]) => {
    const [start, end] = points(numbers);
    return start && end ? [{ start, end }] : [];
  };
  const walls = (list: number[][], exterior: boolean) =>
    list.flatMap((w) => ends(w).map((e) => ({ ...e, thickness: w[4] ?? 0, exterior })));
  const openings = (list: number[][], kind: RawPlan["openings"][number]["kind"]) => list.flatMap((o) => ends(o).map((e) => ({ kind, ...e })));

  return {
    problem: reply.problem,
    dimensions: reply.measurements.flatMap((d) => ends(d.line).map((e) => ({ meters: d.meters, ...e }))),
    estimated_width_meters: reply.guessed_width,
    walls: [...walls(reply.outer_walls, true), ...walls(reply.inner_walls, false)],
    openings: [...openings(reply.doors, "door"), ...openings(reply.windows, "window"), ...openings(reply.passages, "passage")],
    rooms: reply.rooms.map((r) => ({ name: r.name, kind: r.kind, corners: points(r.outline) })),
    notes: reply.notes,
  };
}
