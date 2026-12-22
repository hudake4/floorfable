import path from "node:path";

export function readingsFolder(): string {
  return process.env["FLOORFABLE_CACHE_DIR"] ?? path.join(process.cwd(), ".cache", "readings");
}
