import { errorReplySchema, findFloorsReplySchema, readPlanReplySchema } from "../../lib/api-replies.ts";
import type { ReadPlanReply } from "../../lib/api-replies.ts";
import type { Floor } from "../../lib/floors.ts";
import { AppError } from "./app-error.ts";

type Reply = { ok: boolean; content: unknown };

export async function requestFloors(pages: Blob[], signal: AbortSignal): Promise<Floor[]> {
  const body = new FormData();
  for (const page of pages) {
    body.append("page", page);
  }
  const reply = await post("/api/find-floors", body, signal);
  return findFloorsReplySchema.parse(reply).floors;
}

export async function requestReading(picture: Blob, again: boolean, signal: AbortSignal): Promise<ReadPlanReply> {
  const body = new FormData();
  body.set("plan", picture);
  if (again) {
    body.set("again", "yes");
  }
  const reply = await post("/api/read-plan", body, signal);
  return readPlanReplySchema.parse(reply);
}

async function post(url: string, body: FormData, signal: AbortSignal): Promise<unknown> {
  const { ok, content } = await send(url, body, signal);
  if (!ok) {
    throw new AppError(errorReplySchema.parse(content).error);
  }
  return content;
}

async function send(url: string, body: FormData, signal: AbortSignal): Promise<Reply> {
  try {
    const response = await fetch(url, { method: "POST", body, signal });
    return { ok: response.ok, content: await response.json() };
  } catch (error) {
    throw new AppError("Couldn't reach the app. Check that it's still running, then try again.", { cause: error });
  }
}
