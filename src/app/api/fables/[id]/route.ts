import { fableChangesSchema } from "../../../../lib/fable.ts";
import { deleteFable, getFable, updateFable } from "../../../../server/fables.ts";
import { fail, readJson, requireUser, requireUserOnThisSite } from "../../../../server/requests.ts";

export const runtime = "nodejs";

type Context = { params: Promise<{ id: string }> };

const MAX_CHANGES_LENGTH = 2_000_000;
const NOT_FOUND = "That Fable isn't saved any more.";

export async function GET(request: Request, { params }: Context): Promise<Response> {
  const user = await requireUser(request);
  if (user instanceof Response) {
    return user;
  }
  const { id } = await params;
  const fable = await getFable(user.id, id);
  return fable ? Response.json(fable, { headers: { "cache-control": "private, no-store" } }) : fail(404, NOT_FOUND);
}

export async function PATCH(request: Request, { params }: Context): Promise<Response> {
  const user = await requireUserOnThisSite(request);
  if (user instanceof Response) {
    return user;
  }
  const changes = await readJson(request, fableChangesSchema, MAX_CHANGES_LENGTH);
  if (changes instanceof Response) {
    return changes;
  }
  const { id } = await params;
  const fable = await updateFable(user.id, id, changes);
  return fable ? Response.json(fable) : fail(404, NOT_FOUND);
}

export async function DELETE(request: Request, { params }: Context): Promise<Response> {
  const user = await requireUserOnThisSite(request);
  if (user instanceof Response) {
    return user;
  }
  const { id } = await params;
  return (await deleteFable(user.id, id)) ? new Response(null, { status: 204 }) : fail(404, NOT_FOUND);
}
