import sharp from "sharp";
import { z } from "zod";

import { fableSettingsSchema, fableTitleSchema } from "../../../lib/fable.ts";
import { itemAt } from "../../../lib/item-at.ts";
import { rawPlanSchema } from "../../../lib/plan/schema.ts";
import { createFable, listFables, MAX_FABLES } from "../../../server/fables.ts";
import { fail, parseJson, readUpload, requireUser, requireUserOnThisSite } from "../../../server/requests.ts";

export const runtime = "nodejs";

const MAX_PLAN_LENGTH = 2_000_000;
const MAX_PIXELS = 100_000_000;
const NOT_SAVED = "That Fable couldn't be saved.";
const FULL = `You've saved ${MAX_FABLES} Fables, which is the most there's room for. Delete one to save another.`;
const PICTURE_TYPES = new Map<string, string>([
  ["jpeg", "image/jpeg"],
  ["png", "image/png"],
  ["webp", "image/webp"],
  ["gif", "image/gif"],
]);

const jsonSchema = z.string().max(MAX_PLAN_LENGTH).transform(parseJson);
const sizeSchema = z.coerce.number().int().min(1).max(100_000);
const fieldsSchema = z.object({
  title: fableTitleSchema,
  plan: jsonSchema.pipe(rawPlanSchema),
  settings: jsonSchema.pipe(fableSettingsSchema),
  width: sizeSchema,
  height: sizeSchema,
});

type Fields = z.infer<typeof fieldsSchema>;

export async function GET(request: Request): Promise<Response> {
  const user = await requireUser(request);
  if (user instanceof Response) {
    return user;
  }
  return Response.json({ fables: await listFables(user.id) }, { headers: { "cache-control": "private, no-store" } });
}

export async function POST(request: Request): Promise<Response> {
  const user = await requireUserOnThisSite(request);
  if (user instanceof Response) {
    return user;
  }
  const upload = await readUpload(request, "picture", MAX_PLAN_LENGTH);
  if (upload instanceof Response) {
    return upload;
  }
  const fable = readFields(upload.form);
  if (fable instanceof Response) {
    return fable;
  }
  const picture = new Uint8Array(await itemAt(upload.files, 0).arrayBuffer());
  const pictureType = await findPictureType(picture);
  if (pictureType === undefined) {
    return fail(415, "That file couldn't be opened. Use a JPG, PNG, WebP or GIF picture.");
  }
  const id = await createFable(user.id, { ...fable, picture, pictureType });
  return id === null ? fail(409, FULL) : Response.json({ id }, { status: 201 });
}

function readFields(form: FormData): Fields | Response {
  const fields = fieldsSchema.safeParse(Object.fromEntries(form));
  return fields.success ? fields.data : fail(400, fields.error.issues[0]?.message ?? NOT_SAVED);
}

async function findPictureType(picture: Uint8Array): Promise<string | undefined> {
  try {
    const { format } = await sharp(picture, { limitInputPixels: MAX_PIXELS }).metadata();
    return PICTURE_TYPES.get(format);
  } catch {
    return undefined;
  }
}
