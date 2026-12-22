import { z } from "zod";

import type { CatalogReader } from "../read/types.ts";
import { ApiError } from "./api-error.ts";
import { respond } from "./respond.ts";

const bodySchema = z.object({ source: z.string().optional() }).strict();

export async function requestRefresh(request: Request, store: CatalogReader): Promise<Response> {
  const { data } = bodySchema.safeParse(readJson(await request.text()));
  if (!data) {
    throw new ApiError(400, 'The body may only have a "source".');
  }
  const queued = await store.requestRefresh(data.source);
  if (data.source !== undefined && queued.length === 0) {
    throw new ApiError(404, `No source called ${data.source} is switched on.`);
  }
  return respond({ queued }, 202);
}

function readJson(text: string): unknown {
  if (text.trim().length === 0) {
    return {};
  }
  try {
    return JSON.parse(text);
  } catch {
    throw new ApiError(400, 'The body must be JSON, such as {"source":"medley"}.');
  }
}
