import { fableListReplySchema, fableSchema, OWNER_HEADER, savedFableReplySchema } from "../../lib/fable.ts";
import type { Fable, FableChanges, FableSummary } from "../../lib/fable.ts";
import { AppError } from "../app-error.ts";
import { request } from "../request.ts";
import { SignedOutError } from "../signed-out-error.ts";

type NewFable = Pick<Fable, "title" | "plan" | "settings" | "width" | "height"> & { ownerId: string; picture: Blob };

type SavedFable = { id: string; ownerId: string };

export async function requestFables(ownerId: string, signal: AbortSignal | null): Promise<FableSummary[]> {
  return fableListReplySchema.parse(await request("/api/fables", { signal, headers: ownedBy(ownerId) })).fables;
}

export async function requestFable({ id, ownerId }: SavedFable, signal: AbortSignal): Promise<Fable> {
  return fableSchema.parse(await request(`/api/fables/${id}`, { signal, headers: ownedBy(ownerId) }));
}

export async function requestSavedPicture({ id, ownerId }: SavedFable, signal: AbortSignal): Promise<Blob> {
  return requestPicture(`/api/fables/${id}/picture`, { signal, headers: ownedBy(ownerId) });
}

export async function requestPicture(address: string, init: RequestInit = {}): Promise<Blob> {
  const response = await fetch(address, init);
  if (response.status === 401) {
    throw new SignedOutError("Sign in again to open that floor plan.");
  }
  if (!response.ok) {
    throw new AppError("The picture of that floor plan couldn't be loaded. Try again.");
  }
  return response.blob();
}

export async function createFable(fable: NewFable): Promise<string> {
  const { ownerId, title, plan, settings, picture, width, height } = fable;
  const body = new FormData();
  body.set("title", title);
  body.set("plan", JSON.stringify(plan));
  body.set("settings", JSON.stringify(settings));
  body.set("picture", picture);
  body.set("width", String(width));
  body.set("height", String(height));
  return savedFableReplySchema.parse(await request("/api/fables", { method: "POST", body, headers: ownedBy(ownerId) }))
    .id;
}

export async function changeFable({ id, ownerId }: SavedFable, changes: FableChanges): Promise<void> {
  await request(`/api/fables/${id}`, {
    method: "PATCH",
    body: JSON.stringify(changes),
    headers: { "content-type": "application/json", ...ownedBy(ownerId) },
  });
}

export async function deleteFable({ id, ownerId }: SavedFable): Promise<void> {
  await request(`/api/fables/${id}`, { method: "DELETE", headers: ownedBy(ownerId) });
}

function ownedBy(ownerId: string): Record<string, string> {
  return { [OWNER_HEADER]: ownerId };
}
