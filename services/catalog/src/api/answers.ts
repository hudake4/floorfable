import { createHash } from "node:crypto";

import type { CachedAnswer, ResponseCache } from "../cache.ts";
import { JSON_TYPE } from "./respond.ts";

type Make = () => Promise<unknown>;

export type AnswersOptions = { cache: ResponseCache; ttlMs: number; now: () => number };

const ETAG_CHARS = 27;

export class Answers {
  private readonly options: AnswersOptions;
  private readonly underWay = new Map<string, Promise<CachedAnswer>>();

  constructor(options: AnswersOptions) {
    this.options = options;
  }

  async respond(request: Request, key: string, make: Make): Promise<Response> {
    const { body, etag, madeAt } = await this.answerFor(key, make);
    const headers = {
      etag,
      "cache-control": "private, max-age=120, stale-while-revalidate=300",
      age: String(Math.max(0, Math.floor((this.options.now() - madeAt) / 1000))),
    };
    return knows(request, etag)
      ? new Response(null, { status: 304, headers })
      : new Response(body, { status: 200, headers: { "content-type": JSON_TYPE, ...headers } });
  }

  private async answerFor(key: string, make: Make): Promise<CachedAnswer> {
    const kept = await this.lookUp(key);
    return kept ?? this.underWay.get(key) ?? this.start(key, make);
  }

  private async start(key: string, make: Make): Promise<CachedAnswer> {
    const answer = this.make(key, make);
    this.underWay.set(key, answer);
    return answer;
  }

  private async make(key: string, make: Make): Promise<CachedAnswer> {
    try {
      const madeAt = this.options.now();
      const body = JSON.stringify(await make());
      const answer = { body, etag: etagOf(body), madeAt };
      await this.keep(key, answer);
      return answer;
    } finally {
      this.underWay.delete(key);
    }
  }

  private async lookUp(key: string): Promise<CachedAnswer | null> {
    try {
      return await this.options.cache.get(key);
    } catch {
      return null;
    }
  }

  private async keep(key: string, answer: CachedAnswer): Promise<boolean> {
    try {
      await this.options.cache.set(key, answer, this.options.ttlMs);
      return true;
    } catch {
      return false;
    }
  }
}

function etagOf(body: string): string {
  return `W/"${createHash("sha256").update(body).digest("base64url").slice(0, ETAG_CHARS)}"`;
}

function knows({ headers }: Request, etag: string): boolean {
  const known = headers.get("if-none-match")?.split(",") ?? [];
  return known.some((tag) => tag.trim() === etag || tag.trim() === "*");
}
