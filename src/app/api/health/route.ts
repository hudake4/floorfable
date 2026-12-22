import { db } from "../../../server/db.ts";
import { fail } from "../../../server/requests.ts";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

export async function GET(): Promise<Response> {
  try {
    const database = await db();
    database.prepare("SELECT 1").get();
    return Response.json({ status: "ok" }, { headers: { "cache-control": "no-store" } });
  } catch (error) {
    console.error("The database can't be used:", error);
    return fail(503, "Floorfable can't use its database.");
  }
}
