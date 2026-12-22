import { mkdtemp, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import path from "node:path";

import { afterAll, beforeAll, vi } from "vitest";

import { auth } from "../server/auth.ts";
import { closeDatabases, db } from "../server/db.ts";
import { startPasswordTry } from "../server/lockout.ts";

type Person = { email: string; password?: string };

const PASSWORD = "correct horse battery";
let requestCount = 0;

export function tempAccounts(): void {
  let folder = "";

  beforeAll(async () => {
    folder = await mkdtemp(path.join(tmpdir(), "floorfable-accounts-"));
    vi.stubEnv("FLOORFABLE_DATA_DIR", folder);
  });

  afterAll(async () => {
    await closeDatabases();
    vi.unstubAllEnvs();
    await rm(folder, { recursive: true, force: true });
  });
}

export async function callAuth(route: string, body: object, headers: Record<string, string> = {}): Promise<Response> {
  const { handler } = await auth();
  return handler(
    new Request(`http://localhost/api/auth${route}`, {
      method: "POST",
      body: JSON.stringify(body),
      headers: {
        "content-type": "application/json",
        origin: "http://localhost",
        "x-forwarded-for": differentAddress(),
        ...headers,
      },
    }),
  );
}

export async function signUp({ email, password = PASSWORD }: Person): Promise<Response> {
  return callAuth("/sign-up/email", { email, password, name: "Tester", callbackURL: "/login" });
}

export async function signIn({ email, password = PASSWORD }: Person): Promise<Response> {
  return callAuth("/sign-in/email", { email, password });
}

export async function newUser(email: string): Promise<{ cookie: string }> {
  await signUp({ email });
  const database = await db();
  database.prepare("UPDATE users SET emailVerified = 1 WHERE email = ?").run(email.toLowerCase());
  return { cookie: cookieFrom(await signIn({ email })) };
}

export async function tryPasswords(email: string, times: number, now?: number): Promise<boolean[]> {
  return Promise.all(Array.from({ length: times }, async () => startPasswordTry(email, now)));
}

export function cookieFrom(response: Response): string {
  return response.headers
    .getSetCookie()
    .map((cookie) => cookie.replace(/;.*$/u, ""))
    .join("; ");
}

function differentAddress(): string {
  requestCount += 1;
  return `10.0.${Math.floor(requestCount / 250)}.${(requestCount % 250) + 1}`;
}
