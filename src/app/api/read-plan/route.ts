import type { ReadPlanReply } from "../../../lib/api-replies.ts";
import { itemAt } from "../../../lib/item-at.ts";
import { looksWrong } from "../../../lib/plan/build.ts";
import { rawPlanSchema } from "../../../lib/plan/schema.ts";
import type { RawPlan } from "../../../lib/plan/schema.ts";
import { describeCost } from "../../../server/claude-cost.ts";
import type { Settings } from "../../../server/claude.ts";
import { prepareImage } from "../../../server/image.ts";
import type { PreparedImage } from "../../../server/image.ts";
import { FIRST_LOOK, readingKey, readPlan, SECOND_LOOK } from "../../../server/read-plan.ts";
import { explainFailure, readUpload, requireUserOnThisSite } from "../../../server/requests.ts";
import { findReading, saveReading } from "../../../server/saved-readings.ts";

export const runtime = "nodejs";
export const maxDuration = 300;

export async function POST(request: Request): Promise<Response> {
  const user = await requireUserOnThisSite(request);
  if (user instanceof Response) {
    return user;
  }
  const upload = await readUpload(request, "plan");
  if (upload instanceof Response) {
    return upload;
  }

  try {
    const bytes = await itemAt(upload.files, 0).arrayBuffer();
    const image = await prepareImage(new Uint8Array(bytes));
    const plan = upload.form.has("again")
      ? await readAgain(image, request.signal)
      : await readOnce(image, request.signal);
    return Response.json({ plan, image: image.full } satisfies ReadPlanReply);
  } catch (error) {
    return explainFailure(request, error);
  }
}

async function readAgain(image: PreparedImage, signal: AbortSignal): Promise<RawPlan> {
  const plan = await look(image, signal, SECOND_LOOK);
  await saveReading(readingKey(image), plan);
  return plan;
}

async function readOnce(image: PreparedImage, signal: AbortSignal): Promise<RawPlan> {
  const key = readingKey(image);
  const saved = await findReading(key, rawPlanSchema);
  if (saved) {
    console.info("Used a saved reading: $0");
    return saved;
  }
  const firstPlan = await look(image, signal, FIRST_LOOK);
  const plan = looksWrong(firstPlan) ? await look(image, signal, SECOND_LOOK) : firstPlan;
  await saveReading(key, plan);
  return plan;
}

async function look(image: PreparedImage, signal: AbortSignal, settings: Settings): Promise<RawPlan> {
  const { plan, ...cost } = await readPlan(image, signal, settings);
  console.info(`Read a floor plan with ${describeCost(settings, cost)}`);
  return plan;
}
