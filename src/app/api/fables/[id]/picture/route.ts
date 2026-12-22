import { getPicture } from "../../../../../lib/fables.ts";
import { fail, requireUser } from "../../../../../lib/requests.ts";

export const runtime = "nodejs";

/** The floor plan's picture, as it was uploaded. */
export async function GET(request: Request, { params }: { params: Promise<{ id: string }> }) {
  const user = requireUser(request);
  if (user instanceof Response) return user;
  const { id } = await params;
  const picture = /^[0-9a-f-]{36}$/.test(id) ? getPicture(user.id, id) : null;
  if (!picture) return fail(404, "That Fable isn't saved any more.");
  return new Response(Buffer.from(picture.data), {
    headers: {
      "content-type": picture.type,
      "cache-control": "private, no-store",
      "x-content-type-options": "nosniff",
      "content-security-policy": "default-src 'none'; sandbox",
    },
  });
}
