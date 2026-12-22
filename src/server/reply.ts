import { z } from "zod";

import { roomKindSchema } from "../lib/plan/schema.ts";
import type { OpeningKind, Pixel, RawPlan } from "../lib/plan/schema.ts";

type PixelSegment = { start: Pixel; end: Pixel };

const line = z.array(z.number());

export const replySchema = z.object({
  problem: z
    .string()
    .nullable()
    .describe(
      "null for a floor plan. Otherwise one plain sentence saying what the picture shows, with every list left empty.",
    ),
  measurements: z.array(z.object({ meters: z.number(), line: line.describe("[x1, y1, x2, y2]") })),
  guessed_width: z
    .number()
    .nullable()
    .describe("Overall width in metres, only if measurements is empty. Otherwise null."),
  outer_walls: z.array(line).describe("Each [x1, y1, x2, y2, thickness]"),
  inner_walls: z.array(line).describe("Each [x1, y1, x2, y2, thickness]"),
  doors: z.array(line).describe("Each [x1, y1, x2, y2]"),
  windows: z.array(line).describe("Each [x1, y1, x2, y2]"),
  passages: z.array(line).describe("Each [x1, y1, x2, y2]"),
  rooms: z.array(
    z.object({
      name: z.string(),
      kind: roomKindSchema,
      outline: line.describe("[x1, y1, x2, y2, x3, y3, ...]"),
    }),
  ),
  notes: z.array(z.string()),
});

export type Reply = z.infer<typeof replySchema>;

export function unpackReply(reply: Reply, offset: Pixel): RawPlan {
  return {
    problem: reply.problem,
    dimensions: reply.measurements.flatMap(({ meters, line: numbers }) =>
      toSegments(numbers, offset).map((segment) => ({ meters, ...segment })),
    ),
    estimated_width_meters: reply.guessed_width,
    walls: [...unpackWalls(reply.outer_walls, true, offset), ...unpackWalls(reply.inner_walls, false, offset)],
    openings: [
      ...unpackOpenings(reply.doors, "door", offset),
      ...unpackOpenings(reply.windows, "window", offset),
      ...unpackOpenings(reply.passages, "passage", offset),
    ],
    rooms: reply.rooms.map(({ name, kind, outline }) => ({ name, kind, corners: toPixels(outline, offset) })),
    notes: reply.notes,
  };
}

function unpackWalls(lines: number[][], exterior: boolean, offset: Pixel): RawPlan["walls"] {
  return lines.flatMap((numbers) =>
    toSegments(numbers, offset).map((segment) => ({ ...segment, thickness: numbers[4] ?? 0, exterior })),
  );
}

function unpackOpenings(lines: number[][], kind: OpeningKind, offset: Pixel): RawPlan["openings"] {
  return lines.flatMap((numbers) => toSegments(numbers, offset).map((segment) => ({ kind, ...segment })));
}

function toSegments(numbers: number[], offset: Pixel): PixelSegment[] {
  const [start, end] = toPixels(numbers, offset);
  return start && end ? [{ start, end }] : [];
}

function toPixels(numbers: number[], offset: Pixel): Pixel[] {
  return numbers.flatMap((x, index) => {
    const y = numbers[index + 1];
    return index % 2 === 0 && y !== undefined ? [{ x: x + offset.x, y: y + offset.y }] : [];
  });
}
