import { createHash, timingSafeEqual } from "node:crypto";

import { hasText } from "../has-text.ts";
import { ApiError } from "./api-error.ts";

export type Access = { token: string | null; loopbackOnly: boolean };

const LOOPBACK_HOSTS = new Set(["localhost", "127.0.0.1", "[::1]"]);

export function authorize({ headers }: Request, { token, loopbackOnly }: Access): void {
  if (loopbackOnly) {
    refuseOtherSites(headers);
  }
  if (token !== null && !hasBearer(headers, token)) {
    throw new ApiError(401, "Send the service's token as 'Authorization: Bearer <token>'.");
  }
}

function refuseOtherSites(headers: Headers): void {
  const site = headers.get("sec-fetch-site");
  if (hasText(site) && site !== "none") {
    throw new ApiError(403, "This service is for our own servers, not for browsers.");
  }
  const host = (headers.get("host") ?? "").replace(/:\d+$/u, "").toLowerCase();
  if (host.length > 0 && !LOOPBACK_HOSTS.has(host)) {
    throw new ApiError(403, "Unexpected host name.");
  }
}

function hasBearer(headers: Headers, token: string): boolean {
  const given = /^Bearer\s+(?<token>.+)$/iu.exec(headers.get("authorization") ?? "")?.groups?.token;
  return given !== undefined && timingSafeEqual(digest(given), digest(token));
}

function digest(text: string): Buffer {
  return createHash("sha256").update(text).digest();
}
