import { randomUUID } from "node:crypto";
import type { DatabaseSync } from "node:sqlite";

import { z } from "zod";

import { fableSchema } from "../lib/fable.ts";
import type { Fable, FableChanges, FableSettings, FableSummary } from "../lib/fable.ts";
import type { RawPlan } from "../lib/plan/schema.ts";
import { db } from "./db.ts";

export const MAX_FABLES = 50;

export type NewFable = {
  title: string;
  plan: RawPlan;
  settings: FableSettings;
  width: number;
  height: number;
  picture: Uint8Array;
  pictureType: string;
};
type Picture = { data: Uint8Array<ArrayBuffer>; type: string };

const summaryRowsSchema = z.array(z.object({ id: z.string(), title: z.string(), updated_at: z.number() }));
const fableRowSchema = z.object({
  id: z.string(),
  title: z.string(),
  plan: z.string(),
  settings: z.string(),
  width: z.number(),
  height: z.number(),
  updated_at: z.number(),
});
const pictureRowSchema = z.object({ picture: z.instanceof(Uint8Array), picture_type: z.string() });
const countRowSchema = z.object({ count: z.number() });

export async function listFables(userId: string): Promise<FableSummary[]> {
  const database = await db();
  const rows = database
    .prepare("SELECT id, title, updated_at FROM fables WHERE user_id = ? ORDER BY updated_at DESC, rowid DESC")
    .all(userId);
  return summaryRowsSchema.parse(rows).map(({ id, title, updated_at: updatedAt }) => ({ id, title, updatedAt }));
}

export async function getFable(userId: string, id: string): Promise<Fable | null> {
  const database = await db();
  const row = database
    .prepare("SELECT id, title, plan, settings, width, height, updated_at FROM fables WHERE id = ? AND user_id = ?")
    .get(id, userId);
  if (!row) {
    return null;
  }
  const { plan, settings, updated_at: updatedAt, ...rest } = fableRowSchema.parse(row);
  const parsed: { plan: unknown; settings: unknown } = { plan: JSON.parse(plan), settings: JSON.parse(settings) };
  return fableSchema.parse({ ...rest, updatedAt, ...parsed });
}

export async function getPicture(userId: string, id: string): Promise<Picture | null> {
  const database = await db();
  const row = database.prepare("SELECT picture, picture_type FROM fables WHERE id = ? AND user_id = ?").get(id, userId);
  if (!row) {
    return null;
  }
  const { picture, picture_type: type } = pictureRowSchema.parse(row);
  return { data: new Uint8Array(picture), type };
}

export async function createFable(userId: string, fable: NewFable): Promise<string | null> {
  const database = await db();
  if (countFables(database, userId) >= MAX_FABLES) {
    return null;
  }
  const id = randomUUID();
  const now = Date.now();
  database
    .prepare(
      `INSERT INTO fables (id, user_id, title, plan, settings, picture, picture_type, width, height, created_at, updated_at)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
    )
    .run(
      id,
      userId,
      fable.title,
      JSON.stringify(fable.plan),
      JSON.stringify(fable.settings),
      fable.picture,
      fable.pictureType,
      fable.width,
      fable.height,
      now,
      now,
    );
  return id;
}

export async function updateFable(
  userId: string,
  id: string,
  { title, plan, settings }: FableChanges,
): Promise<Fable | null> {
  const database = await db();
  database
    .prepare(
      `UPDATE fables
       SET title = COALESCE(?, title), plan = COALESCE(?, plan), settings = COALESCE(?, settings), updated_at = ?
       WHERE id = ? AND user_id = ?`,
    )
    .run(title ?? null, toJson(plan), toJson(settings), Date.now(), id, userId);
  return getFable(userId, id);
}

export async function deleteFable(userId: string, id: string): Promise<boolean> {
  const database = await db();
  return database.prepare("DELETE FROM fables WHERE id = ? AND user_id = ?").run(id, userId).changes === 1;
}

function countFables(database: DatabaseSync, userId: string): number {
  const row = database.prepare("SELECT COUNT(*) AS count FROM fables WHERE user_id = ?").get(userId);
  return countRowSchema.parse(row).count;
}

function toJson(value: RawPlan | FableSettings | undefined): string | null {
  return value ? JSON.stringify(value) : null;
}
