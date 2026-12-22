import path from "node:path";

import { hasText } from "../lib/has-text.ts";

export function readingsFolder(): string {
  return process.env["FLOORFABLE_CACHE_DIR"] ?? path.join(process.cwd(), ".cache", "readings");
}

export function dataFolder(): string {
  return process.env["FLOORFABLE_DATA_DIR"] ?? path.join(process.cwd(), ".data");
}

export function isProduction(): boolean {
  return process.env.NODE_ENV === "production";
}

export function findSetting(name: string): string | null {
  const value = process.env[name];
  return hasText(value) ? value : null;
}

export function findList(name: string): string[] {
  const entries = (findSetting(name) ?? "").split(",").map((entry) => entry.trim());
  return entries.filter((entry) => hasText(entry));
}
