import { findFloorsReplySchema, readPlanReplySchema } from "../../lib/api-replies.ts";
import type { ReadPlanReply } from "../../lib/api-replies.ts";
import type { Floor } from "../../lib/floors.ts";
import { request } from "../request.ts";

export async function requestFloors(pages: Blob[], signal: AbortSignal): Promise<Floor[]> {
  const body = new FormData();
  for (const page of pages) {
    body.append("page", page);
  }
  const reply = await request("/api/find-floors", { method: "POST", body, signal });
  return findFloorsReplySchema.parse(reply).floors;
}

export async function requestReading(picture: Blob, again: boolean, signal: AbortSignal): Promise<ReadPlanReply> {
  const body = new FormData();
  body.set("plan", picture);
  if (again) {
    body.set("again", "yes");
  }
  const reply = await request("/api/read-plan", { method: "POST", body, signal });
  return readPlanReplySchema.parse(reply);
}
