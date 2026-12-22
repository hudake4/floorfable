import { changesSchema, deleteFable, getFable, updateFable } from "../../../../lib/fables.ts";
import { fail, readJson, refuseOtherSites, requireUser } from "../../../../lib/requests.ts";

export const runtime = "nodejs";

type Context = { params: Promise<{ id: string }> };

const NOT_FOUND = "That Fable isn't saved any more.";
const looksLikeId = (id: string) => /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/.test(id);

/** One Fable's name, plan and settings. Its picture is served from /picture. */
export async function GET(request: Request, { params }: Context) {
  const user = requireUser(request);
  if (user instanceof Response) return user;
  const { id } = await params;
  const fable = looksLikeId(id) ? getFable(user.id, id) : null;
  return fable ? Response.json(fable, { headers: { "cache-control": "private, no-store" } }) : fail(404, NOT_FOUND);
}

/** Changes the name, the plan or the settings of a Fable. */
export async function PATCH(request: Request, { params }: Context) {
  const refused = refuseOtherSites(request);
  if (refused) return refused;
  const user = requireUser(request);
  if (user instanceof Response) return user;
  const { id } = await params;
  const changes = await readJson(request, changesSchema, 2_000_000);
  if (changes instanceof Response) return changes;
  const fable = looksLikeId(id) ? updateFable(user.id, id, changes) : null;
  return fable ? Response.json(fable) : fail(404, NOT_FOUND);
}

export async function DELETE(request: Request, { params }: Context) {
  const refused = refuseOtherSites(request);
  if (refused) return refused;
  const user = requireUser(request);
  if (user instanceof Response) return user;
  const { id } = await params;
  return looksLikeId(id) && deleteFable(user.id, id) ? new Response(null, { status: 204 }) : fail(404, NOT_FOUND);
}
