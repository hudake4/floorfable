import { mkdtemp, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import path from "node:path";
import { afterAll, beforeAll, vi } from "vitest";
import { POST as signUp } from "../app/api/auth/signup/route.ts";
import { closeDatabases } from "../lib/db.ts";

/** Gives each test file its own empty accounts database. Call it once at the top of a test file. */
export function tempAccounts() {
  let folder: string;
  beforeAll(async () => {
    folder = await mkdtemp(path.join(tmpdir(), "floorfable-accounts-"));
    vi.stubEnv("FLOORFABLE_DATA_DIR", folder);
  });
  afterAll(async () => {
    closeDatabases();
    vi.unstubAllEnvs();
    await rm(folder, { recursive: true, force: true });
  });
}

export const json = (body: unknown, headers: Record<string, string> = {}) => ({
  method: "POST",
  body: JSON.stringify(body),
  headers: { "content-type": "application/json", ...headers },
});

/** Makes an account and gives back the cookie that proves who's signed in. */
export async function newUser(email: string, password = "correct horse battery") {
  const response = await signUp(new Request("http://localhost/api/auth/signup", json({ email, password })));
  return { response, cookie: (response.headers.get("set-cookie") ?? "").split(";")[0]! };
}
