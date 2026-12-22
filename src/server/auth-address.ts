import { randomBytes } from "node:crypto";
import { readFile, writeFile } from "node:fs/promises";
import path from "node:path";

import type { BetterAuthOptions } from "better-auth";

import { dataFolder, findSetting, isProduction } from "./env.ts";

type AuthAddress = { baseURL: NonNullable<BetterAuthOptions["baseURL"]>; secret: string };

const OWN_COMPUTER = ["localhost", "localhost:*", "127.0.0.1", "127.0.0.1:*"];

export async function findAuthAddress(): Promise<AuthAddress> {
  const address = findSetting("BETTER_AUTH_URL");
  const secret = findSetting("BETTER_AUTH_SECRET");
  if (isProduction() && (address === null || secret === null)) {
    throw new Error("Set BETTER_AUTH_URL and BETTER_AUTH_SECRET before running in production. See .env.example.");
  }
  return {
    baseURL: address ?? { allowedHosts: OWN_COMPUTER, protocol: "http", fallback: "http://localhost:3000" },
    secret: secret ?? (await developmentSecret()),
  };
}

async function developmentSecret(): Promise<string> {
  const file = path.join(dataFolder(), "development-secret");
  try {
    await writeFile(file, randomBytes(32).toString("base64url"), { flag: "wx", mode: 0o600 });
  } catch (error) {
    if (!(error instanceof Error && "code" in error && error.code === "EEXIST")) {
      throw error;
    }
  }
  return readFile(file, "utf8");
}
