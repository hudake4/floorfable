import { describeCost } from "../../../lib/claude.ts";
import { FINDER, findFloors, floorsKey, PAGE_TILES } from "../../../lib/find-floors.ts";
import { MAX_PAGES, type Floor } from "../../../lib/floors.ts";
import { prepareImage } from "../../../lib/image.ts";
import { explainFailure, fail, readUpload } from "../../../lib/requests.ts";
import { findReading, saveReading } from "../../../lib/saved-readings.ts";

export const runtime = "nodejs";
export const maxDuration = 120;

/** Takes pictures of a document's pages and gives back where each floor is, lowest first. */
export async function POST(request: Request) {
  const upload = await readUpload(request, "page");
  if (upload instanceof Response) return upload;
  if (upload.files.length > MAX_PAGES) return fail(413, `Only ${MAX_PAGES} pages can be searched at a time.`);

  try {
    const pages = await Promise.all(upload.files.map(async (file) => prepareImage(new Uint8Array(await file.arrayBuffer()), PAGE_TILES)));
    const key = floorsKey(pages);
    const saved = await findReading<Floor[]>(key);
    if (saved) {
      console.log("Used a saved list of floors: $0");
      return Response.json({ floors: saved });
    }
    const { floors, ...cost } = await findFloors(pages, request.signal);
    console.log(`Looked for floors with ${describeCost(FINDER, cost)}`);
    await saveReading(key, floors);
    return Response.json({ floors });
  } catch (error) {
    return explainFailure(request, error);
  }
}
