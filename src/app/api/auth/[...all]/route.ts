import { auth } from "../../../../server/auth.ts";

export const runtime = "nodejs";

export async function GET(request: Request): Promise<Response> {
  const { handler } = await auth();
  return handler(request);
}

export async function POST(request: Request): Promise<Response> {
  const { handler } = await auth();
  return handler(request);
}
