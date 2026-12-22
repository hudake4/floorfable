import { once } from "node:events";
import { mkdtemp, rm } from "node:fs/promises";
import { createServer } from "node:net";
import { tmpdir } from "node:os";
import path from "node:path";
import { env } from "node:process";
import { debuglog } from "node:util";

import EmbeddedPostgres from "embedded-postgres";

import { hasText } from "../../src/has-text.ts";

type Running = { postgres: EmbeddedPostgres; folder: string };

const debug = debuglog("catalog-postgres");
let running: Running | null = null;

export async function setup(): Promise<void> {
  if (hasText(env.TEST_DATABASE_URL)) {
    return;
  }
  const folder = await mkdtemp(path.join(tmpdir(), "catalog-pg-"));
  const port = await findFreePort();
  const postgres = new EmbeddedPostgres({
    databaseDir: folder,
    port,
    user: "postgres",
    password: "postgres",
    persistent: false,
    onLog: (line) => {
      debug("%s", line);
    },
    initdbFlags: ["--encoding=UTF8", "--locale=C"],
  });
  running = { postgres, folder };
  await postgres.initialise();
  await postgres.start();
  env.TEST_DATABASE_URL = `postgres://postgres:postgres@127.0.0.1:${port}/postgres`;
}

export async function teardown(): Promise<void> {
  if (running) {
    await running.postgres.stop();
    await rm(running.folder, { recursive: true, force: true, maxRetries: 5, retryDelay: 200 });
  }
}

async function findFreePort(): Promise<number> {
  const probe = createServer().listen(0, "127.0.0.1");
  await once(probe, "listening");
  const address = probe.address();
  const closed = once(probe, "close");
  probe.close();
  await closed;
  if (address === null || typeof address === "string") {
    throw new Error("The test database has no port to listen on.");
  }
  return address.port;
}
