import { randomUUID } from "node:crypto";
import { z } from "zod";
import { db } from "./db.ts";
import { rawPlanSchema, type RawPlan } from "./plan/schema.ts";
import type { SunSettings } from "./sun.ts";

/**
 * A Fable is one floor plan someone saved: the picture they uploaded, what Claude read
 * from it, and how they had the model set up. Every function takes the owner's id, and
 * nobody can reach a Fable that isn't theirs.
 */
export const MAX_FABLES = 50;

/** How the model was set up when it was saved. */
export type FableSettings = {
  units: "ft" | "m";
  sun: { on: boolean; settings: SunSettings | null };
};

const validZone = (zone: string) => {
  try {
    new Intl.DateTimeFormat("en-US", { timeZone: zone });
    return true;
  } catch {
    return false;
  }
};

const sunSettings: z.ZodType<SunSettings> = z.object({
  place: z.object({
    name: z.string().max(100),
    latitude: z.number().min(-90).max(90),
    longitude: z.number().min(-180).max(180),
    zone: z.string().max(64).refine(validZone),
  }),
  date: z
    .string()
    .regex(/^(19[5-9]\d|20[0-4]\d|2050)-\d\d-\d\d$/)
    .refine((date) => !Number.isNaN(Date.parse(`${date}T12:00:00Z`))),
  minutes: z.number().min(0).max(1440),
  facing: z.number().min(0).max(360),
});

export const settingsSchema: z.ZodType<FableSettings> = z.object({
  units: z.enum(["ft", "m"]),
  sun: z.object({ on: z.boolean(), settings: sunSettings.nullable() }),
});

export const titleSchema = z
  .string({ error: "Give the Fable a name." })
  .trim()
  .min(1, "Give the Fable a name.")
  .max(80, "Use a name of 80 characters or fewer.");

/** What can be changed on a Fable that's already saved. The picture stays as it was. */
export const changesSchema = z
  .object({ title: titleSchema, plan: rawPlanSchema, settings: settingsSchema })
  .partial()
  .refine((changes) => Object.keys(changes).length > 0, "There was nothing to change.");

export type FableSummary = { id: string; title: string; updatedAt: number };
export type Fable = FableSummary & { plan: RawPlan; settings: FableSettings; width: number; height: number };
export type NewFable = {
  title: string;
  plan: RawPlan;
  settings: FableSettings;
  width: number;
  height: number;
  picture: Uint8Array;
  pictureType: string;
};

/** Newest first. */
export function listFables(userId: string): FableSummary[] {
  const rows = db().prepare("SELECT id, title, updated_at FROM fables WHERE user_id = ? ORDER BY updated_at DESC, rowid DESC").all(userId) as {
    id: string;
    title: string;
    updated_at: number;
  }[];
  return rows.map((row) => ({ id: row.id, title: row.title, updatedAt: row.updated_at }));
}

export function getFable(userId: string, id: string): Fable | null {
  const row = db().prepare("SELECT id, title, plan, settings, width, height, updated_at FROM fables WHERE id = ? AND user_id = ?").get(id, userId) as
    | { id: string; title: string; plan: string; settings: string; width: number; height: number; updated_at: number }
    | undefined;
  if (!row) return null;
  return {
    id: row.id,
    title: row.title,
    plan: JSON.parse(row.plan),
    settings: JSON.parse(row.settings),
    width: row.width,
    height: row.height,
    updatedAt: row.updated_at,
  };
}

export function getPicture(userId: string, id: string): { data: Uint8Array; type: string; updatedAt: number } | null {
  const row = db().prepare("SELECT picture, picture_type, updated_at FROM fables WHERE id = ? AND user_id = ?").get(id, userId) as
    | { picture: Uint8Array; picture_type: string; updated_at: number }
    | undefined;
  return row ? { data: row.picture, type: row.picture_type, updatedAt: row.updated_at } : null;
}

/** Gives back the new Fable's id, or "full" when the person has as many as they're allowed. */
export function createFable(userId: string, fable: NewFable): string | "full" {
  const database = db();
  const { count } = database.prepare("SELECT COUNT(*) AS count FROM fables WHERE user_id = ?").get(userId) as { count: number };
  if (count >= MAX_FABLES) return "full";
  const id = randomUUID();
  const now = Date.now();
  database
    .prepare(
      `INSERT INTO fables (id, user_id, title, plan, settings, picture, picture_type, width, height, created_at, updated_at)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
    )
    .run(id, userId, fable.title, JSON.stringify(fable.plan), JSON.stringify(fable.settings), fable.picture, fable.pictureType, fable.width, fable.height, now, now);
  return id;
}

/** Gives back the Fable as it is now, or null if there's no such Fable. */
export function updateFable(userId: string, id: string, changes: z.output<typeof changesSchema>): Fable | null {
  const sets: string[] = [];
  const values: (string | number)[] = [];
  if (changes.title !== undefined) sets.push("title = ?"), values.push(changes.title);
  if (changes.plan !== undefined) sets.push("plan = ?"), values.push(JSON.stringify(changes.plan));
  if (changes.settings !== undefined) sets.push("settings = ?"), values.push(JSON.stringify(changes.settings));
  const { changes: found } = db()
    .prepare(`UPDATE fables SET ${sets.join(", ")}, updated_at = ? WHERE id = ? AND user_id = ?`)
    .run(...values, Date.now(), id, userId);
  return found ? getFable(userId, id) : null;
}

export function deleteFable(userId: string, id: string): boolean {
  return db().prepare("DELETE FROM fables WHERE id = ? AND user_id = ?").run(id, userId).changes > 0;
}
