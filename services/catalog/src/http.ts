import { setTimeout as delay } from "node:timers/promises";

import { fetch as undiciFetch } from "undici";

import { followRedirects } from "./follow-redirects.ts";
import { HostPace } from "./host-pace.ts";
import { HttpError } from "./http-error.ts";
import type { FetcherOptions, HttpClient } from "./http-types.ts";
import { publicOnlyAgent, sameSite } from "./net.ts";
import { Requester } from "./requester.ts";
import { RobotsRules } from "./robots-rules.ts";

const DEFAULT_MAX_BYTES = 20 * 1024 * 1024;

export function createFetcher(options: FetcherOptions): HttpClient {
  const { userAgent, delayMs, timeoutMs = 30_000, retries = 3, maxBytes = DEFAULT_MAX_BYTES, signal } = options;
  const agent = options.fetch ? undefined : publicOnlyAgent();
  const { fetch = undiciFetch, sleep = sleepUntilStopped } = options;
  const pace = new HostPace(delayMs, sleep, signal);
  const requester = new Requester({ userAgent, timeoutMs, retries, pace, fetch, sleep, signal, dispatcher: agent });
  const [product = userAgent] = userAgent.split(/[/\s]/u);
  const robots = new RobotsRules({ requester, pace, product, signal });
  const obeyRobots = async (step: URL): Promise<void> => robots.obey(step);

  return {
    get: async (rawUrl, { accept } = {}) => {
      const start = parseUrl(rawUrl);
      const { status, bytes, url } = await followRedirects(requester, start, {
        accept,
        maxBytes,
        check: async (step) => {
          assertSameSite(start, step);
          await obeyRobots(step);
        },
      });
      return { status, ok: isOk(status), text: bytes.toString("utf8"), url };
    },
    download: async (rawUrl, ask) => {
      const { status, bytes, url } = await followRedirects(requester, parseUrl(rawUrl), { ...ask, check: obeyRobots });
      return { status, ok: isOk(status), bytes, url };
    },
    close: async () => {
      await agent?.close();
    },
  };
}

async function sleepUntilStopped(ms: number, signal?: AbortSignal): Promise<void> {
  await delay(ms, undefined, { signal });
}

function assertSameSite(start: URL, step: URL): void {
  if (!sameSite(step.href, start.href)) {
    throw new HttpError(`${start.href} redirects to another site, ${step.host}`);
  }
}

function isOk(status: number): boolean {
  return status >= 200 && status < 300;
}

function parseUrl(rawUrl: string): URL {
  if (!URL.canParse(rawUrl)) {
    throw new HttpError(`Not a web address: ${rawUrl}`);
  }
  return new URL(rawUrl);
}
