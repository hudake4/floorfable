import sharp from "sharp";
import { z } from "zod";
import { createFable, listFables, MAX_FABLES, settingsSchema, titleSchema } from "../../../lib/fables.ts";
import { rawPlanSchema } from "../../../lib/plan/schema.ts";
import { fail, readUpload, refuseOtherSites, requireUser } from "../../../lib/requests.ts";

export const runtime = "nodejs";

const noStore = { "cache-control": "private, no-store" };

/** Everything the signed-in person has saved, newest first. */
export async function GET(request: Request) {
  const user = requireUser(request);
  if (user instanceof Response) return user;
  return Response.json({ fables: listFables(user.id) }, { headers: noStore });
}

const fields = z.object({
  title: titleSchema,
  plan: z.string().transform((text) => JSON.parse(text)).pipe(rawPlanSchema),
  settings: z.string().transform((text) => JSON.parse(text)).pipe(settingsSchema),
  width: z.coerce.number().int().min(1).max(100_000),
  height: z.coerce.number().int().min(1).max(100_000),
});

const TYPES: Record<string, string> = { jpeg: "image/jpeg", png: "image/png", webp: "image/webp", gif: "image/gif" };

/** Saves a new Fable: the floor plan's picture, what was read from it, and how the model was set up. */
export async function POST(request: Request) {
  const refused = refuseOtherSites(request);
  if (refused) return refused;
  const user = requireUser(request);
  if (user instanceof Response) return user;

  // Room for what was read from the picture, on top of the picture itself.
  const upload = await readUpload(request, "picture", 2_000_000);
  if (upload instanceof Response) return upload;

  let parsed: z.output<typeof fields>;
  try {
    parsed = fields.parse(Object.fromEntries(["title", "plan", "settings", "width", "height"].map((name) => [name, upload.form.get(name)])));
  } catch (error) {
    return fail(400, error instanceof z.ZodError ? (error.issues[0]?.message ?? "That Fable couldn't be saved.") : "That Fable couldn't be saved.");
  }

  const picture = new Uint8Array(await upload.files[0]!.arrayBuffer());
  // The type comes from the picture itself, because it's served back under that type.
  const format = await sharp(picture, { limitInputPixels: 100_000_000 })
    .metadata()
    .then((meta) => meta.format)
    .catch(() => undefined);
  const pictureType = TYPES[format ?? ""];
  if (!pictureType) return fail(415, "That file couldn't be opened. Use a JPG, PNG, WebP or GIF picture.");

  const id = createFable(user.id, { ...parsed, picture, pictureType });
  if (id === "full") return fail(409, `You've saved ${MAX_FABLES} Fables, which is the most there's room for. Delete one to save another.`);
  return Response.json({ id }, { status: 201 });
}
