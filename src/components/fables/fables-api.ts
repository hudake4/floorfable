import { fableListReplySchema, fableSchema, savedFableReplySchema } from "../../lib/fable.ts";
import type { Fable, FableChanges, FableSummary } from "../../lib/fable.ts";
import { AppError } from "../app-error.ts";
import { request } from "../request.ts";

type NewFable = Pick<Fable, "title" | "plan" | "settings" | "width" | "height"> & { picture: Blob };

export async function requestFables(signal: AbortSignal | null): Promise<FableSummary[]> {
  return fableListReplySchema.parse(await request("/api/fables", { signal })).fables;
}

export async function requestFable(id: string, signal: AbortSignal): Promise<Fable> {
  return fableSchema.parse(await request(`/api/fables/${id}`, { signal }));
}

export async function requestPicture(address: string, signal: AbortSignal | null = null): Promise<Blob> {
  const response = await fetch(address, { signal });
  if (!response.ok) {
    throw new AppError("The picture of that floor plan couldn't be loaded. Try again.");
  }
  return response.blob();
}

export async function createFable({ title, plan, settings, picture, width, height }: NewFable): Promise<string> {
  const body = new FormData();
  body.set("title", title);
  body.set("plan", JSON.stringify(plan));
  body.set("settings", JSON.stringify(settings));
  body.set("picture", picture);
  body.set("width", String(width));
  body.set("height", String(height));
  return savedFableReplySchema.parse(await request("/api/fables", { method: "POST", body })).id;
}

export async function changeFable(id: string, changes: FableChanges): Promise<void> {
  await request(`/api/fables/${id}`, {
    method: "PATCH",
    body: JSON.stringify(changes),
    headers: { "content-type": "application/json" },
  });
}

export async function deleteFable(id: string): Promise<void> {
  await request(`/api/fables/${id}`, { method: "DELETE" });
}
