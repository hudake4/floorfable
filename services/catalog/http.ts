/**
 * The only way the service talks to a store. It is deliberately polite: it obeys robots.txt, waits between
 * requests to the same site, backs off when a store says it is busy, and says who it is.
 */

export interface HttpResponse {
  status: number;
  ok: boolean;
  text: string;
  url: string;
}

export interface HttpClient {
  get(url: string, options?: { accept?: string }): Promise<HttpResponse>;
}

export class HttpError extends Error {
  readonly status: number | undefined;

  constructor(message: string, status?: number) {
    super(message);
    this.name = "HttpError";
    this.status = status;
  }
}

/** robots.txt forbids the request, or couldn't be read. Either way, we don't go on. */
export class RobotsError extends Error {
  constructor(message: string) {
    super(message);
    this.name = "RobotsError";
  }
}

export interface FetcherOptions {
  userAgent: string;
  /** Least time between two requests to the same site. */
  delayMs: number;
  timeoutMs?: number;
  /** How many times to try again after a network error or a "busy" answer. */
  retries?: number;
  maxBytes?: number;
  signal?: AbortSignal;
  fetch?: typeof fetch;
  sleep?: (ms: number) => Promise<void>;
  now?: () => number;
}

const RETRY_STATUSES = new Set([429, 500, 502, 503, 504]);
const MAX_RETRY_WAIT_MS = 60_000;
const MAX_CRAWL_DELAY_MS = 30_000;

interface Rule {
  allow: boolean;
  pattern: RegExp;
  length: number;
}

export class Robots {
  private rules: Rule[];
  readonly crawlDelayMs: number;

  constructor(rules: Rule[], crawlDelayMs: number) {
    this.rules = rules;
    this.crawlDelayMs = crawlDelayMs;
  }

  static allowAll = new Robots([], 0);

  /** The rule with the longest matching pattern wins, and an allow beats a disallow of the same length. */
  allows(pathAndQuery: string): boolean {
    let winner: Rule | null = null;
    for (const rule of this.rules) {
      if (!rule.pattern.test(pathAndQuery)) continue;
      if (!winner || rule.length > winner.length || (rule.length === winner.length && rule.allow)) winner = rule;
    }
    return winner ? winner.allow : true;
  }

  /** `product` is our name in a User-agent line, such as "floorfablecatalogbot". */
  static parse(text: string, product: string): Robots {
    type Group = { agents: string[]; rules: Rule[]; delay: number | null };
    const groups: Group[] = [];
    let current: Group | null = null;
    let readingAgents = false;

    for (const line of text.split(/\r?\n/)) {
      const [name, ...rest] = line.replace(/#.*/, "").split(":");
      const field = name?.trim().toLowerCase();
      const value = rest.join(":").trim();
      if (!field) continue;
      if (field === "user-agent") {
        if (!current || !readingAgents) groups.push((current = { agents: [], rules: [], delay: null }));
        current!.agents.push(value.toLowerCase());
        readingAgents = true;
        continue;
      }
      readingAgents = false;
      if (!current) continue;
      if (field === "allow" || field === "disallow") {
        // An empty Disallow means "everything is fine".
        if (value) current.rules.push({ allow: field === "allow", pattern: toPattern(value), length: value.length });
      } else if (field === "crawl-delay") {
        const seconds = Number(value);
        if (Number.isFinite(seconds) && seconds >= 0) current.delay = seconds * 1000;
      }
    }

    const ours = groups.filter((g) => g.agents.some((a) => a !== "*" && a === product.toLowerCase()));
    const chosen = ours.length > 0 ? ours : groups.filter((g) => g.agents.includes("*"));
    const rules = chosen.flatMap((g) => g.rules);
    const delay = chosen.map((g) => g.delay).find((d) => d !== null) ?? 0;
    return new Robots(rules, Math.min(delay, MAX_CRAWL_DELAY_MS));
  }
}

function toPattern(value: string): RegExp {
  const anchored = value.endsWith("$");
  const body = (anchored ? value.slice(0, -1) : value).replace(/[.+?^${}()|[\]\\]/g, "\\$&").replace(/\*/g, ".*");
  return new RegExp(`^${body}${anchored ? "$" : ""}`);
}

export function createFetcher(options: FetcherOptions): HttpClient {
  const { userAgent, delayMs, timeoutMs = 30_000, retries = 3, maxBytes = 50 * 1024 * 1024, signal } = options;
  const doFetch = options.fetch ?? fetch;
  const sleep = options.sleep ?? ((ms: number) => new Promise<void>((resolve) => setTimeout(resolve, ms)));
  const now = options.now ?? Date.now;
  const product = userAgent.split(/[\/\s]/)[0] ?? userAgent;

  /** When each site may next be asked for something. Taking a slot before waiting keeps concurrent callers in line. */
  const nextSlot = new Map<string, number>();
  const robots = new Map<string, Promise<Robots>>();
  const crawlDelay = new Map<string, number>();

  async function throttle(host: string) {
    const gap = Math.max(delayMs, crawlDelay.get(host) ?? 0);
    const start = Math.max(now(), nextSlot.get(host) ?? 0);
    nextSlot.set(host, start + gap);
    const wait = start - now();
    if (wait > 0) await sleep(wait);
  }

  function retryAfter(response: Response, attempt: number): number {
    const header = response.headers.get("retry-after");
    if (header) {
      const seconds = Number(header);
      const ms = Number.isFinite(seconds) ? seconds * 1000 : Date.parse(header) - now();
      if (Number.isFinite(ms) && ms > 0) return Math.min(ms, MAX_RETRY_WAIT_MS);
    }
    return Math.min(1000 * 2 ** attempt, MAX_RETRY_WAIT_MS);
  }

  async function request(url: URL, accept: string | undefined): Promise<HttpResponse> {
    let lastError: unknown;
    for (let attempt = 0; attempt <= retries; attempt++) {
      signal?.throwIfAborted();
      await throttle(url.host);
      try {
        const response = await doFetch(url, {
          headers: { "user-agent": userAgent, accept: accept ?? "*/*", "accept-language": "en" },
          signal: signal ? AbortSignal.any([signal, AbortSignal.timeout(timeoutMs)]) : AbortSignal.timeout(timeoutMs),
        });
        if (RETRY_STATUSES.has(response.status)) {
          lastError = new HttpError(`${url.host} answered ${response.status}`, response.status);
          await response.body?.cancel();
          if (attempt < retries) await sleep(retryAfter(response, attempt));
          continue;
        }
        if (Number(response.headers.get("content-length") ?? 0) > maxBytes) {
          await response.body?.cancel();
          throw new HttpError(`${url} is bigger than ${maxBytes} bytes`, response.status);
        }
        const text = await response.text();
        return { status: response.status, ok: response.ok, text, url: response.url || url.href };
      } catch (error) {
        if (signal?.aborted) throw error;
        if (error instanceof HttpError) throw error;
        lastError = error;
        if (attempt < retries) await sleep(Math.min(1000 * 2 ** attempt, MAX_RETRY_WAIT_MS));
      }
    }
    if (lastError instanceof HttpError) throw lastError;
    throw new HttpError(`Couldn't reach ${url.host}: ${lastError instanceof Error ? lastError.message : String(lastError)}`);
  }

  function rulesFor(origin: string, host: string): Promise<Robots> {
    let known = robots.get(origin);
    if (!known) {
      known = (async () => {
        let response: HttpResponse;
        try {
          response = await request(new URL("/robots.txt", origin), "text/plain");
        } catch (error) {
          throw new RobotsError(`Couldn't read robots.txt for ${host}, so nothing was fetched: ${error instanceof Error ? error.message : error}`);
        }
        // A missing file means everything is allowed. A server that's down means we can't know.
        if (response.status >= 500) throw new RobotsError(`robots.txt for ${host} answered ${response.status}, so nothing was fetched`);
        const parsed = response.ok ? Robots.parse(response.text, product) : Robots.allowAll;
        if (parsed.crawlDelayMs > 0) crawlDelay.set(host, parsed.crawlDelayMs);
        return parsed;
      })();
      // A failure shouldn't stick: the next run gets to try again.
      known.catch(() => robots.delete(origin));
      robots.set(origin, known);
    }
    return known;
  }

  return {
    async get(rawUrl, { accept } = {}) {
      const url = new URL(rawUrl);
      if (url.protocol !== "https:" && url.protocol !== "http:") throw new HttpError(`Not a web address: ${rawUrl}`);
      if (url.pathname !== "/robots.txt") {
        const rules = await rulesFor(url.origin, url.host);
        if (!rules.allows(url.pathname + url.search)) throw new RobotsError(`robots.txt asks bots not to fetch ${url.pathname}`);
      }
      return request(url, accept);
    },
  };
}
