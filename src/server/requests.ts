import type { ErrorReply } from "../lib/api-replies.ts";
import { hasText } from "../lib/has-text.ts";
import { ClaudeError } from "./claude-error.ts";
import { UnreadableImageError } from "./image.ts";

type Upload = { form: FormData; files: File[] };

const MAX_UPLOAD_BYTES = 20 * 1024 * 1024;
const FORM_OVERHEAD_BYTES = 10_000;
const TOO_BIG = "That picture is over 20 MB. Upload a smaller one.";

export function fail(status: number, error: string): Response {
  return Response.json({ error } satisfies ErrorReply, { status });
}

export async function readUpload(request: Request, field: string): Promise<Upload | Response> {
  if (isFromAnotherSite(request)) {
    return fail(403, "Upload the plan from the Floorfable page.");
  }
  if (Number(request.headers.get("content-length") ?? 0) > MAX_UPLOAD_BYTES + FORM_OVERHEAD_BYTES) {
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
  return hasText(site) && site !== "same-origin";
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
