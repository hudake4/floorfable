import { setTimeout as delay } from "node:timers/promises";

import { fetch as undiciFetch } from "undici";
import type { Dispatcher } from "undici";

import { assertPublicUrl, BlockedAddressError, publicOnlyAgent, sameSite } from "./net.ts";
import { Robots } from "./robots.ts";
import { message } from "./types.ts";

/**
 * The only way the service talks to a store. It is deliberately polite: it obeys robots.txt, waits between requests
 * to the same site, backs off when a store says it is busy, and says who it is. It is also wary: every address,
 * including each step of a redirect, has to be on the public internet, and no answer may be bigger than agreed.
 */

export type HttpResponse = {
  status: number;
  ok: boolean;
  text: string;
  url: string;
};

export type BinaryResponse = {
  status: number;
  ok: boolean;
  bytes: Buffer;
  url: string;
};

export type HttpClient = {
  /** Reads a page of a store. Redirects may not leave the store. */
  get(url: string, options?: { accept?: string }): Promise<HttpResponse>;
  /** Downloads a file, which may be on another host, such as a store's image server. */
  download(url: string, options: { accept?: string; maxBytes: number }): Promise<BinaryResponse>;
  close(): Promise<void>;
};

export class HttpError extends Error {
  readonly status: number | undefined;

  constructor(text: string, status?: number) {
    super(text);
    this.name = "HttpError";
    this.status = status;
  }
}

/** robots.txt forbids the request, or couldn't be read. Either way, we don't go on. */
export class RobotsError extends Error {
  /** True when robots.txt was read and says no, false when it couldn't be read. */
  readonly forbidden: boolean;

  constructor(text: string, forbidden: boolean) {
    super(text);
    this.name = "RobotsError";
    this.forbidden = forbidden;
  }
}

type FetchInit = { headers: Record<string, string>; signal: AbortSignal; redirect: "manual"; dispatcher?: Dispatcher };
export type FetchLike = (url: URL, init: FetchInit) => Promise<Response>;

export type FetcherOptions = {
  userAgent: string;
  /** Least time between two requests to the same site. */
  delayMs: number;
  timeoutMs?: number;
  /** How many times to try again after a network error or a "busy" answer. */
  retries?: number;
  maxBytes?: number;
  signal?: AbortSignal;
  fetch?: FetchLike;
  sleep?: (ms: number, signal?: AbortSignal) => Promise<unknown>;
  now?: () => number;
};

const RETRY_STATUSES = new Set([429, 500, 502, 503, 504]);
const REDIRECTS = new Set([301, 302, 303, 307, 308]);
const MAX_REDIRECTS = 5;
const MAX_RETRY_WAIT_MS = 60_000;
/** RFC 9309 asks readers to take in at least 500 KiB. More than that and it isn't really a robots.txt. */
const MAX_ROBOTS_BYTES = 512 * 1024;

/** Reads a body, giving up as soon as it is too big, whatever its headers claimed. */
async function readCapped(response: Response, maxBytes: number, url: URL): Promise<Buffer> {
  const tooBig = () => new HttpError(`${url} is bigger than ${maxBytes} bytes`, response.status);
  if (Number(response.headers.get("content-length") ?? 0) > maxBytes) {
    await response.body?.cancel();
    throw tooBig();
  }
  if (!response.body) {
    return Buffer.alloc(0);
  }
  const chunks: Uint8Array[] = [];
  let size = 0;
  // Leaving the loop early cancels the download.
  for await (const chunk of response.body as unknown as AsyncIterable<Uint8Array>) {
    size += chunk.byteLength;
    if (size > maxBytes) {
      throw tooBig();
    }
    chunks.push(chunk);
  }
  return Buffer.concat(chunks);
}

export function createFetcher(options: FetcherOptions): HttpClient {
  const { userAgent, delayMs, timeoutMs = 30_000, retries = 3, maxBytes = 20 * 1024 * 1024, signal } = options;
  const agent = options.fetch ? undefined : publicOnlyAgent();
  const doFetch = options.fetch ?? (undiciFetch as unknown as FetchLike);
  const sleep = options.sleep ?? (async (ms: number, stop?: AbortSignal) => delay(ms, undefined, { signal: stop }));
  const now = options.now ?? Date.now;
  const product = userAgent.split(/[/\s]/)[0] ?? userAgent;

  /** When each site may next be asked for something. Taking a slot before waiting keeps concurrent callers in line. */
  const nextSlot = new Map<string, number>();
  const robots = new Map<string, Promise<Robots>>();
  const crawlDelay = new Map<string, number>();

  async function throttle(host: string) {
    const gap = Math.max(delayMs, crawlDelay.get(host) ?? 0);
    const start = Math.max(now(), nextSlot.get(host) ?? 0);
    nextSlot.set(host, start + gap);
    const wait = start - now();
    if (wait > 0) {
      await sleep(wait, signal);
    }
  }

  function retryAfter(response: Response, attempt: number): number {
    const header = response.headers.get("retry-after");
    if (header) {
      const seconds = Number(header);
      const ms = Number.isFinite(seconds) ? seconds * 1000 : Date.parse(header) - now();
      if (Number.isFinite(ms) && ms > 0) {
        return Math.min(ms, MAX_RETRY_WAIT_MS);
      }
    }
    return Math.min(1000 * 2 ** attempt, MAX_RETRY_WAIT_MS);
  }

  type Ask = {
    accept: string | undefined;
    maxBytes: number;
    /** Decides whether an address may be asked. Runs again for each step of a redirect. */
    check: (url: URL) => Promise<void> | void;
  };

  /** One request, tried again when the store is busy or unreachable. Redirects come back as they are. */
  async function request(
    url: URL,
    { accept, maxBytes: most }: Ask,
  ): Promise<{ status: number; bytes: Buffer; location: string | null }> {
    let lastError: unknown;
    for (let attempt = 0; attempt <= retries; attempt++) {
      signal?.throwIfAborted();
      await throttle(url.host);
      try {
        const timeout = AbortSignal.timeout(timeoutMs);
        const response = await doFetch(url, {
          headers: { "user-agent": userAgent, accept: accept ?? "*/*", "accept-language": "en" },
          signal: signal ? AbortSignal.any([signal, timeout]) : timeout,
          redirect: "manual",
          ...(agent ? { dispatcher: agent } : {}),
        });
        if (RETRY_STATUSES.has(response.status)) {
          lastError = new HttpError(`${url.host} answered ${response.status}`, response.status);
          await response.body?.cancel();
          if (attempt < retries) {
            await sleep(retryAfter(response, attempt), signal);
          }
          continue;
        }
        const location = REDIRECTS.has(response.status) ? response.headers.get("location") : null;
        if (location) {
          await response.body?.cancel();
          return { status: response.status, bytes: Buffer.alloc(0), location };
        }
        return { status: response.status, bytes: await readCapped(response, most, url), location: null };
      } catch (error) {
        if (signal?.aborted) {
          throw error;
        }
        if (error instanceof HttpError) {
          throw error;
        }
        const cause = error instanceof Error ? error.cause : undefined;
        if (cause instanceof BlockedAddressError) {
          throw new HttpError(cause.message);
        }
        lastError = error;
        if (attempt < retries) {
          await sleep(Math.min(1000 * 2 ** attempt, MAX_RETRY_WAIT_MS), signal);
        }
      }
    }
    if (lastError instanceof HttpError) {
      throw lastError;
    }
    const cause = lastError instanceof Error && lastError.cause ? ` (${message(lastError.cause)})` : "";
    throw new HttpError(`Couldn't reach ${url.host}: ${message(lastError)}${cause}`);
  }

  async function follow(start: URL, ask: Ask): Promise<{ status: number; bytes: Buffer; url: string }> {
    let url = start;
    for (let step = 0; step <= MAX_REDIRECTS; step++) {
      if (url.protocol !== "https:" && url.protocol !== "http:") {
        throw new HttpError(`Not a web address: ${url}`);
      }
      try {
        assertPublicUrl(url);
      } catch (error) {
        throw new HttpError(message(error));
      }
      await ask.check(url);
      const { status, bytes, location } = await request(url, ask);
      if (location === null) {
        return { status, bytes, url: url.href };
      }
      if (!URL.canParse(location, url)) {
        throw new HttpError(`${url} redirects to something that isn't an address`, status);
      }
      const next = new URL(location, url);
      if (url.protocol === "https:" && next.protocol === "http:") {
        throw new HttpError(`${url} redirects to an unencrypted page`, status);
      }
      url = next;
    }
    throw new HttpError(`${start} redirects more than ${MAX_REDIRECTS} times`);
  }

  async function rulesFor(origin: string, host: string): Promise<Robots> {
    let known = robots.get(origin);
    if (!known) {
      known = (async () => {
        let response;
        try {
          response = await follow(new URL("/robots.txt", origin), {
            accept: "text/plain",
            maxBytes: MAX_ROBOTS_BYTES,
            check: () => {},
          });
        } catch (error) {
          if (signal?.aborted) {
            throw error;
          }
          throw new RobotsError(
            `Couldn't read robots.txt for ${host}, so nothing was fetched: ${message(error)}`,
            false,
          );
        }
        // A server that's down means we can't know. One that won't show us its rules doesn't want us there.
        if (response.status >= 500) {
          throw new RobotsError(`robots.txt for ${host} answered ${response.status}, so nothing was fetched`, false);
        }
        if (response.status === 401 || response.status === 403) {
          return Robots.denyAll;
        }
        // Any other missing file means everything is allowed.
        if (response.status < 200 || response.status >= 300) {
          return Robots.allowAll;
        }
        const parsed = Robots.parse(response.bytes.toString("utf8"), product);
        if (parsed.crawlDelayMs > 0) {
          crawlDelay.set(host, parsed.crawlDelayMs);
        }
        return parsed;
      })();
      // A failure shouldn't stick: the next run gets to try again.
      known.catch(() => robots.delete(origin));
      robots.set(origin, known);
    }
    return known;
  }

  async function obeyRobots(url: URL) {
    const rules = await rulesFor(url.origin, url.host);
    if (!rules.allows(url.pathname + url.search)) {
      throw new RobotsError(`robots.txt asks bots not to fetch ${url.pathname}`, true);
    }
  }

  const isOk = (status: number) => status >= 200 && status < 300;
  const parse = (rawUrl: string) => {
    if (!URL.canParse(rawUrl)) {
      throw new HttpError(`Not a web address: ${rawUrl}`);
    }
    return new URL(rawUrl);
  };

  return {
    async get(rawUrl, { accept } = {}) {
      const start = parse(rawUrl);
      const check = async (url: URL) => {
        if (!sameSite(url.href, start.href)) {
          throw new HttpError(`${start} redirects to another site, ${url.host}`);
        }
        await obeyRobots(url);
      };
      const { status, bytes, url } = await follow(start, { accept, maxBytes, check });
      return { status, ok: isOk(status), text: bytes.toString("utf8"), url };
    },

    async download(rawUrl, { accept, maxBytes: most }) {
      const { status, bytes, url } = await follow(parse(rawUrl), { accept, maxBytes: most, check: obeyRobots });
      return { status, ok: isOk(status), bytes, url };
    },

    async close() {
      await agent?.close();
    },
  };
}
