import { ClaudeError } from "./claude.ts";
import { UnreadableImageError } from "./image.ts";

export const MAX_UPLOAD_BYTES = 20 * 1024 * 1024;
const TOO_BIG = "That picture is over 20 MB. Upload a smaller one.";

export const fail = (status: number, error: string) => Response.json({ error }, { status });

/** Checks an upload and unpacks it. Gives back a response instead when something is wrong with it. */
export async function readUpload(request: Request, field: string): Promise<{ form: FormData; files: File[] } | Response> {
  // Every answer costs money, so don't let other websites ask for one through the browser.
  const site = request.headers.get("sec-fetch-site");
  if (site && site !== "same-origin") return fail(403, "Upload the plan from the Floorfable page.");
  if (Number(request.headers.get("content-length") ?? 0) > MAX_UPLOAD_BYTES + 10_000) return fail(413, TOO_BIG);

  let form: FormData;
  try {
    form = await request.formData();
  } catch {
    return fail(400, "The upload didn't arrive in one piece. Try again.");
  }
  const files = form.getAll(field).filter((entry) => entry instanceof File && entry.size > 0) as File[];
  if (files.length === 0) return fail(400, "Choose a floor plan to upload.");
  if (files.reduce((sum, file) => sum + file.size, 0) > MAX_UPLOAD_BYTES) return fail(413, TOO_BIG);
  return { form, files };
}

export function explainFailure(request: Request, error: unknown): Response {
  if (request.signal.aborted) return new Response(null, { status: 499 });
  if (error instanceof UnreadableImageError) return fail(415, error.message);
  console.error(error);
  if (error instanceof ClaudeError) return fail(error.status, error.message);
  return fail(500, "Something went wrong while reading the plan. The terminal running the app has the details.");
}
