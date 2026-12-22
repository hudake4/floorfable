import type { FindFloorsReply } from "../../../lib/api-replies.ts";
import { floorsSchema, MAX_PAGES } from "../../../lib/floors.ts";
import type { Floor } from "../../../lib/floors.ts";
import { describeCost } from "../../../server/claude-cost.ts";
import { FINDER, findFloors, floorsKey, PAGE_TILES } from "../../../server/find-floors.ts";
import { prepareImage } from "../../../server/image.ts";
import type { PreparedImage } from "../../../server/image.ts";
import { explainFailure, fail, readUpload, requireUserOnThisSite } from "../../../server/requests.ts";
import { findReading, saveReading } from "../../../server/saved-readings.ts";

export const runtime = "nodejs";
export const maxDuration = 120;

export async function POST(request: Request): Promise<Response> {
  const user = await requireUserOnThisSite(request);
  if (user instanceof Response) {
    return user;
  }
  const upload = await readUpload(request, "page");
  if (upload instanceof Response) {
    return upload;
  }
  if (upload.files.length > MAX_PAGES) {
    return fail(413, `Only ${MAX_PAGES} pages can be searched at a time.`);
  }

  try {
    const pages = await Promise.all(upload.files.map(async (file) => preparePage(file)));
    const floors = await findOnce(pages, request.signal);
    return Response.json({ floors } satisfies FindFloorsReply);
  } catch (error) {
    return explainFailure(request, error);
  }
}

async function preparePage(file: File): Promise<PreparedImage> {
  const bytes = await file.arrayBuffer();
  return prepareImage(new Uint8Array(bytes), PAGE_TILES);
}

async function findOnce(pages: PreparedImage[], signal: AbortSignal): Promise<Floor[]> {
  const key = floorsKey(pages);
  const saved = await findReading(key, floorsSchema);
  if (saved) {
    console.info("Used a saved list of floors: $0");
    return saved;
  }
  const { floors, ...cost } = await findFloors(pages, signal);
  console.info(`Looked for floors with ${describeCost(FINDER, cost)}`);
  await saveReading(key, floors);
  return floors;
}
