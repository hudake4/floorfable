import { followRedirects } from "./follow-redirects.ts";
import type { Landed } from "./follow-redirects.ts";
import type { HostPace } from "./host-pace.ts";
import { message } from "./message.ts";
import type { Requester } from "./requester.ts";
import { RobotsError } from "./robots-error.ts";
import { Robots } from "./robots.ts";

type RobotsRulesOptions = {
  requester: Requester;
  pace: HostPace;
  product: string;
  signal: AbortSignal | undefined;
};

const MAX_ROBOTS_BYTES = 512 * 1024;

export class RobotsRules {
  private readonly known = new Map<string, Promise<Robots>>();
  private readonly options: RobotsRulesOptions;

  constructor(options: RobotsRulesOptions) {
    this.options = options;
  }

  async obey(url: URL): Promise<void> {
    const rules = await this.rulesFor(url);
    if (!rules.allows(url.pathname + url.search)) {
      throw new RobotsError(`robots.txt asks bots not to fetch ${url.pathname}`, true);
    }
  }

  private async rulesFor(url: URL): Promise<Robots> {
    const known = this.known.get(url.origin);
    if (known) {
      return known;
    }
    const reading = this.readRules(url);
    this.known.set(url.origin, reading);
    try {
      return await reading;
    } catch (error) {
      this.known.delete(url.origin);
      throw error;
    }
  }

  private async readRules({ origin, host }: URL): Promise<Robots> {
    const { status, bytes } = await this.fetchRules(origin, host);
    if (status >= 500) {
      throw new RobotsError(`robots.txt for ${host} answered ${status}, so nothing was fetched`, false);
    }
    if (status === 401 || status === 403) {
      return Robots.denyAll;
    }
    if (status < 200 || status >= 300) {
      return Robots.allowAll;
    }
    const robots = Robots.parse(bytes.toString("utf8"), this.options.product);
    if (robots.crawlDelayMs > 0) {
      this.options.pace.slowDown(host, robots.crawlDelayMs);
    }
    return robots;
  }

  private async fetchRules(origin: string, host: string): Promise<Landed> {
    try {
      const address = new URL("/robots.txt", origin);
      return await followRedirects(this.options.requester, address, {
        accept: "text/plain",
        maxBytes: MAX_ROBOTS_BYTES,
      });
    } catch (error) {
      if (this.options.signal?.aborted === true) {
        throw error;
      }
      throw new RobotsError(`Couldn't read robots.txt for ${host}, so nothing was fetched: ${message(error)}`, false);
    }
  }
}
