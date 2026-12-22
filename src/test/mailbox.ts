import { vi } from "vitest";

import { auth } from "../server/auth.ts";
import { sendEmail } from "../server/email.ts";

export const lastEmail = () => vi.mocked(sendEmail).mock.lastCall?.[0];

export function linkInEmail(): string {
  return /http\S+/u.exec(lastEmail()?.text ?? "")?.[0] ?? "";
}

export async function follow(link: string, cookie = ""): Promise<Response> {
  const { handler } = await auth();
  return handler(new Request(link, { headers: { cookie } }));
}

export async function resetToken(): Promise<string | null> {
  const page = await follow(linkInEmail());
  return new URL(page.headers.get("location") ?? "", "http://localhost").searchParams.get("token");
}
