import { createHash } from "node:crypto";

export function fingerprint(email: string): string {
  return createHash("sha256").update(email.toLowerCase()).digest("hex");
}
