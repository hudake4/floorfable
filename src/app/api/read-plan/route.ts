import { describeCost, type Settings } from "../../../lib/claude.ts";
import { prepareImage } from "../../../lib/image.ts";
import { looksWrong } from "../../../lib/plan/build.ts";
import type { RawPlan } from "../../../lib/plan/schema.ts";
import { FIRST_LOOK, readingKey, readPlan, SECOND_LOOK } from "../../../lib/read-plan.ts";
import { explainFailure, readUpload } from "../../../lib/requests.ts";
import { findReading, saveReading } from "../../../lib/saved-readings.ts";

export const runtime = "nodejs";
export const maxDuration = 300;

/** Takes a picture of one floor and gives back its walls, openings and rooms. */
export async function POST(request: Request) {
  const upload = await readUpload(request, "plan");
  if (upload instanceof Response) return upload;
  const again = upload.form.has("again");

  try {
    const image = await prepareImage(new Uint8Array(await upload.files[0]!.arrayBuffer()));
    const key = readingKey(image);
    const saved = again ? null : await findReading<RawPlan>(key);
    if (saved) {
      console.log("Used a saved reading: $0");
      return Response.json({ plan: saved, image: image.full });
    }
    const look = async (settings: Settings) => {
      const { plan, ...cost } = await readPlan(image, request.signal, settings);
      console.log(`Read a floor plan with ${describeCost(settings, cost)}`);
      return plan;
    };
    let plan = await look(again ? SECOND_LOOK : FIRST_LOOK);
    if (!again && looksWrong(plan)) plan = await look(SECOND_LOOK);
    await saveReading(key, plan);
    return Response.json({ plan, image: image.full });
  } catch (error) {
    return explainFailure(request, error);
  }
}
