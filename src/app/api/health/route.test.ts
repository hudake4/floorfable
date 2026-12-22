import { mkdtemp, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import path from "node:path";

import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import { closeDatabases } from "../../../server/db.ts";
import { GET as checkHealth } from "./route.ts";

describe("asking whether the app is healthy", () => {
  let folder = "";

  beforeEach(async () => {
    folder = await mkdtemp(path.join(tmpdir(), "floorfable-health-"));
  });

  afterEach(async () => {
    await closeDatabases();
    vi.unstubAllEnvs();
    vi.restoreAllMocks();
    await rm(folder, { recursive: true, force: true });
  });

  it("says yes when the database can be used", async () => {
    vi.stubEnv("FLOORFABLE_DATA_DIR", folder);
    const reply = await checkHealth();

    expect(reply.status).toBe(200);
    await expect(reply.json()).resolves.toStrictEqual({ status: "ok" });
  });

  it("says no when the database can't be opened, without giving the reason away", async () => {
    const file = path.join(folder, "not-a-folder");
    await writeFile(file, "");
    vi.stubEnv("FLOORFABLE_DATA_DIR", file);
    const log = vi.spyOn(console, "error").mockReturnValue();
    const reply = await checkHealth();

    expect(reply.status).toBe(503);
    await expect(reply.json()).resolves.toStrictEqual({ error: "Floorfable can't use its database." });
    expect(log).toHaveBeenCalledOnce();
  });
});
