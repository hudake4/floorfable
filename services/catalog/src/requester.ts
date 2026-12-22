import { BlockedAddressError } from "./blocked-address-error.ts";
import { hasText } from "./has-text.ts";
import type { HostPace } from "./host-pace.ts";
import { HttpError } from "./http-error.ts";
import type { FetchInit, FetchLike, Sleep, WebResponse } from "./http-types.ts";
import { message } from "./message.ts";
import { readCapped } from "./read-capped.ts";

export type Ask = { accept?: string | undefined; maxBytes: number };

export type Answer = { status: number; bytes: Buffer; location: string | null };

type Busy = { problem: HttpError; retryAfterMs: number | null };

export type RequesterOptions = {
  userAgent: string;
  timeoutMs: number;
  retries: number;
  pace: HostPace;
  fetch: FetchLike;
  sleep: Sleep;
  signal: AbortSignal | undefined;
  dispatcher: FetchInit["dispatcher"];
};

const RETRY_STATUSES = new Set([429, 500, 502, 503, 504]);
const REDIRECTS = new Set([301, 302, 303, 307, 308]);
const MAX_RETRY_WAIT_MS = 60_000;

export class Requester {
  private readonly options: RequesterOptions;

  constructor(options: RequesterOptions) {
    this.options = options;
  }

  async send(url: URL, ask: Ask, attempt = 0): Promise<Answer> {
    const { signal, pace, retries, sleep } = this.options;
    signal?.throwIfAborted();
    await pace.takeTurn(url.host);
    const outcome = await this.tryOnce(url, ask);
    if (!("problem" in outcome)) {
      return outcome;
    }
    if (attempt >= retries) {
      throw outcome.problem;
    }
    await sleep(outcome.retryAfterMs ?? Math.min(1000 * 2 ** attempt, MAX_RETRY_WAIT_MS), signal);
    return this.send(url, ask, attempt + 1);
  }

  private async tryOnce(url: URL, ask: Ask): Promise<Answer | Busy> {
    try {
      const response = await this.options.fetch(url, this.initFor(ask));
      return await readAnswer(url, response, ask.maxBytes);
    } catch (error) {
      if (this.options.signal?.aborted === true || error instanceof HttpError) {
        throw error;
      }
      const cause = error instanceof Error ? error.cause : undefined;
      if (cause instanceof BlockedAddressError) {
        throw new HttpError(cause.message);
      }
      const detail = cause === undefined ? "" : ` (${message(cause)})`;
      return {
        problem: new HttpError(`Couldn't reach ${url.host}: ${message(error)}${detail}`),
        retryAfterMs: null,
      };
    }
  }

  private initFor({ accept }: Ask): FetchInit {
    const { userAgent, timeoutMs, signal, dispatcher } = this.options;
    const timeout = AbortSignal.timeout(timeoutMs);
    return {
      headers: { "user-agent": userAgent, accept: accept ?? "*/*", "accept-language": "en" },
      signal: signal ? AbortSignal.any([signal, timeout]) : timeout,
      redirect: "manual",
      ...(dispatcher ? { dispatcher } : {}),
    };
  }
}

async function readAnswer(url: URL, response: WebResponse, maxBytes: number): Promise<Answer | Busy> {
  const { status, headers, body } = response;
  if (RETRY_STATUSES.has(status)) {
    await body?.cancel();
    return {
      problem: new HttpError(`${url.host} answered ${status}`, status),
      retryAfterMs: readRetryAfter(headers.get("retry-after")),
    };
  }
  const location = REDIRECTS.has(status) ? headers.get("location") : null;
  if (hasText(location)) {
    await body?.cancel();
    return { status, bytes: Buffer.alloc(0), location };
  }
  return { status, bytes: await readCapped(response, maxBytes, url), location: null };
}

function readRetryAfter(header: string | null): number | null {
  if (!hasText(header)) {
    return null;
  }
  const seconds = Number(header);
  const wait = Number.isFinite(seconds) ? seconds * 1000 : Date.parse(header) - Date.now();
  return Number.isFinite(wait) && wait > 0 ? Math.min(wait, MAX_RETRY_WAIT_MS) : null;
}
