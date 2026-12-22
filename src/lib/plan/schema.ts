import { z } from "zod";

const ROOM_KINDS = [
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

const pixelSchema = z.object({ x: z.number(), y: z.number() });
export const roomKindSchema = z.enum(ROOM_KINDS);
const openingKindSchema = z.enum(["door", "window", "passage"]);

export const rawPlanSchema = z.object({
  problem: z.string().nullable(),
  dimensions: z.array(z.object({ meters: z.number(), start: pixelSchema, end: pixelSchema })),
  estimated_width_meters: z.number().nullable(),
  walls: z.array(z.object({ start: pixelSchema, end: pixelSchema, thickness: z.number(), exterior: z.boolean() })),
  openings: z.array(z.object({ kind: openingKindSchema, start: pixelSchema, end: pixelSchema })),
  rooms: z.array(z.object({ name: z.string(), kind: roomKindSchema, corners: z.array(pixelSchema) })),
  notes: z.array(z.string()),
});

export type RoomKind = z.infer<typeof roomKindSchema>;
export type OpeningKind = z.infer<typeof openingKindSchema>;
export type Pixel = z.infer<typeof pixelSchema>;
export type RawPlan = z.infer<typeof rawPlanSchema>;
