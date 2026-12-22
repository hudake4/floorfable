import type { FetchLike, FetcherOptions } from "../../src/http-types.ts";
import { itemAt } from "../../src/item-at.ts";

type Reply = (() => Response) | Error;
type Call = { url: string; at: number; headers: Headers };

export type Replies = Readonly<Record<string, Reply | readonly Reply[]>>;

export type FakeWeb = FetcherOptions & { calls: Call[]; waits: number[]; fetch: FetchLike };

export function fakeWeb(replies: Replies): FakeWeb {
  const calls: Call[] = [];
  const waits: number[] = [];
  return {
    userAgent: "FloorfableCatalogBot/0.1",
    delayMs: 1000,
    calls,
    waits,
    fetch: async ({ href }, { headers }) => {
      const earlier = calls.filter(({ url }) => url === href).length;
      calls.push({ url: href, at: Date.now(), headers: new Headers(headers) });
      return answer(await Promise.resolve(replies[href]), earlier);
    },
    sleep: async (ms) => {
      await Promise.resolve(waits.push(ms));
    },
  };
}

export function page(body: string, init?: ResponseInit): Reply {
  return () => new Response(body, init);
}

export function redirect(location: string): Reply {
  return () => new Response(null, { status: 302, headers: { location } });
}

export function pagesAsked({ calls }: FakeWeb): Call[] {
  return calls.filter(({ url }) => !url.endsWith("robots.txt"));
}

function answer(replies: Reply | readonly Reply[] = page("not found", { status: 404 }), earlier = 0): Response {
  const list = [replies].flat();
  const reply = itemAt(list, Math.min(earlier, list.length - 1));
  if (reply instanceof Error) {
    throw reply;
  }
  return reply();
}
