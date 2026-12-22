import { randomBytes } from "node:crypto";
import { mkdir, readFile, writeFile } from "node:fs/promises";
import path from "node:path";

import type { BetterAuthOptions } from "better-auth";

import { dataFolder, findSetting, isProduction } from "./env.ts";

type AuthAddress = { baseURL: NonNullable<BetterAuthOptions["baseURL"]>; secret: string };

const OWN_COMPUTER = ["localhost", "localhost:*", "127.0.0.1", "127.0.0.1:*"];
const OWN_HOSTNAMES = new Set(["localhost", "127.0.0.1"]);
const MIN_SECRET = 32;

export async function findAuthAddress(): Promise<AuthAddress> {
  const address = findSetting("BETTER_AUTH_URL");
  const secret = findSetting("BETTER_AUTH_SECRET");
  if (isProduction()) {
    checkForProduction(address, secret);
  }
  if (secret !== null && secret.length < MIN_SECRET) {
    throw new Error(`BETTER_AUTH_SECRET needs at least ${MIN_SECRET} characters. Make one: openssl rand -base64 32`);
  }
  return {
    baseURL: address ?? { allowedHosts: OWN_COMPUTER, protocol: "http", fallback: "http://localhost:3000" },
    secret: secret ?? (await developmentSecret()),
  };
}

function checkForProduction(address: string | null, secret: string | null): void {
  if (address === null || secret === null) {
    throw new Error("Set BETTER_AUTH_URL and BETTER_AUTH_SECRET before running in production. See .env.example.");
  }
  if (!isPrivateOnTheWay(address)) {
    throw new Error("BETTER_AUTH_URL must start with https://, or passwords and sessions could be read on the way.");
  }
}

function isPrivateOnTheWay(address: string): boolean {
  if (!URL.canParse(address)) {
    return false;
  }
  const { protocol, hostname } = new URL(address);
  return protocol === "https:" || (protocol === "http:" && OWN_HOSTNAMES.has(hostname));
}

async function developmentSecret(): Promise<string> {
  const file = path.join(dataFolder(), "development-secret");
  await mkdir(dataFolder(), { recursive: true });
  try {
    await writeFile(file, randomBytes(32).toString("base64url"), { flag: "wx", mode: 0o600 });
  } catch (error) {
    if (!(error instanceof Error && "code" in error && error.code === "EEXIST")) {
      throw error;
    }
  }
  return readFile(file, "utf8");
}
