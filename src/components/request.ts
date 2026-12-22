import { errorReplySchema } from "../lib/api-replies.ts";
import { AppError } from "./app-error.ts";
import { SignedOutError } from "./signed-out-error.ts";

type Reply = { status: number; ok: boolean; content: unknown };

export async function request(url: string, init: RequestInit): Promise<unknown> {
  const { status, ok, content } = await send(url, init);
  if (ok) {
    return content;
  }
  const { error } = errorReplySchema.parse(content);
  throw status === 401 ? new SignedOutError(error) : new AppError(error);
}

async function send(url: string, init: RequestInit): Promise<Reply> {
  try {
    const response = await fetch(url, init);
    const content: unknown = response.status === 204 ? null : await response.json();
    return { status: response.status, ok: response.ok, content };
  } catch (error) {
    throw new AppError("Couldn't reach the app. Check that it's still running, then try again.", { cause: error });
  }
}
