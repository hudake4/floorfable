import { HttpError } from "./http-error.ts";
import { message } from "./message.ts";
import { assertPublicUrl } from "./net.ts";
import type { Ask, Requester } from "./requester.ts";

export type Checked = Ask & { check?: (url: URL) => Promise<void> };

export type Landed = { status: number; bytes: Buffer; url: string };

const MAX_REDIRECTS = 5;

export async function followRedirects(requester: Requester, start: URL, ask: Checked): Promise<Landed> {
  return visit(requester, [start], ask);
}

async function visit(requester: Requester, trail: readonly [URL, ...URL[]], ask: Checked): Promise<Landed> {
  const [start] = trail;
  const url = trail.at(-1) ?? start;
  if (trail.length > MAX_REDIRECTS + 1) {
    throw new HttpError(`${start.href} redirects more than ${MAX_REDIRECTS} times`);
  }
  assertCallable(url);
  await ask.check?.(url);
  const { status, bytes, location } = await requester.send(url, ask);
  if (location === null) {
    return { status, bytes, url: url.href };
  }
  return visit(requester, [start, ...trail.slice(1), nextStep(url, location, status)], ask);
}

function assertCallable(url: URL): void {
  if (url.protocol !== "https:" && url.protocol !== "http:") {
    throw new HttpError(`Not a web address: ${url.href}`);
  }
  try {
    assertPublicUrl(url);
  } catch (error) {
    throw new HttpError(message(error));
  }
}

function nextStep(url: URL, location: string, status: number): URL {
  if (!URL.canParse(location, url)) {
    throw new HttpError(`${url.href} redirects to something that isn't an address`, status);
  }
  const next = new URL(location, url);
  if (url.protocol === "https:" && next.protocol === "http:") {
    throw new HttpError(`${url.href} redirects to an unencrypted page`, status);
  }
  return next;
}
