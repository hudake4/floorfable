import type { z } from "zod";

import type { ErrorReply } from "../lib/api-replies.ts";
import { OWNER_HEADER } from "../lib/fable.ts";
import { hasText } from "../lib/has-text.ts";
import type { User } from "../lib/user.ts";
import { currentUser } from "./auth.ts";
import { ClaudeError } from "./claude-error.ts";
import { UnreadableImageError } from "./image.ts";

type Upload = { form: FormData; files: File[] };

const MAX_UPLOAD_BYTES = 20 * 1024 * 1024;
const FORM_OVERHEAD_BYTES = 10_000;
const TOO_BIG = "That picture is over 20 MB. Upload a smaller one.";

export function fail(status: number, error: string): Response {
  return Response.json({ error } satisfies ErrorReply, { status });
}

export async function requireUser(request: Request): Promise<User | Response> {
  const user = await currentUser(request.headers);
  if (!user) {
    return fail(401, "Sign in to use your own floor plans and Fables.");
  }
  const expected = request.headers.get(OWNER_HEADER) ?? user.id;
  return expected === user.id ? user : fail(401, "Someone else is signed in now. Sign in again to carry on.");
}

export async function requireUserOnThisSite(request: Request): Promise<User | Response> {
  return isFromAnotherSite(request) ? fail(403, "Use Floorfable from its own page.") : requireUser(request);
}

export async function readJson<Output>(
  request: Request,
  schema: z.ZodType<Output>,
  maxLength: number,
): Promise<Output | Response> {
  const text = await request.text();
  if (text.length > maxLength) {
    return fail(413, "That's too much to save in one go.");
  }
  const parsed = schema.safeParse(parseJson(text));
  return parsed.success ? parsed.data : fail(400, parsed.error.issues[0]?.message ?? "That wasn't understood.");
}

export function parseJson(text: string): unknown {
  try {
    return JSON.parse(text);
  } catch {
    return undefined;
  }
}

export async function readUpload(request: Request, field: string, extraBytes = 0): Promise<Upload | Response> {
  const maxBytes = MAX_UPLOAD_BYTES + FORM_OVERHEAD_BYTES + extraBytes;
  if (Number(request.headers.get("content-length") ?? 0) > maxBytes) {
    return fail(413, TOO_BIG);
  }
  const form = await readForm(request);
  if (!form) {
    return fail(400, "The upload didn't arrive in one piece. Try again.");
  }
  const files = form
    .getAll(field)
    .filter((entry) => entry instanceof File)
    .filter(({ size }) => size > 0);
  if (files.length === 0) {
    return fail(400, "Choose a floor plan to upload.");
  }
  if (files.reduce((sum, { size }) => sum + size, 0) > MAX_UPLOAD_BYTES) {
    return fail(413, TOO_BIG);
  }
  return { form, files };
}

function isFromAnotherSite(request: Request): boolean {
  const site = request.headers.get("sec-fetch-site");
  if (hasText(site)) {
    return site !== "same-origin";
  }
  const origin = request.headers.get("origin");
  return hasText(origin) && hostOf(origin) !== (request.headers.get("host") ?? hostOf(request.url));
}

function hostOf(address: string): string | null {
  return URL.canParse(address) ? new URL(address).host : null;
}

async function readForm(request: Request): Promise<FormData | null> {
  try {
    return await request.formData();
  } catch {
    return null;
  }
}

export function explainFailure(request: Request, error: unknown): Response {
  if (request.signal.aborted) {
    return new Response(null, { status: 499 });
  }
  if (error instanceof UnreadableImageError) {
    return fail(415, error.message);
  }
  console.error(error);
  if (error instanceof ClaudeError) {
    return fail(error.status, error.message);
  }
  return fail(500, "Something went wrong while reading the plan. The terminal running the app has the details.");
}
