import { HttpError } from "../../src/http-error.ts";
import type { HttpClient, HttpResponse } from "../../src/http-types.ts";

export type Reply = string | { status: number; body?: string } | Error;

const NOT_FOUND: Reply = { status: 404, body: "not found" };

export type FakeHttp = HttpClient & { requests: string[] };

export function fakeHttp(routes: Readonly<Record<string, Reply>>): FakeHttp {
  const requests: string[] = [];
  return {
    requests,
    get: async (url) => {
      requests.push(url);
      return answer(url, await Promise.resolve(routes[url]));
    },
    download: async () => {
      throw await Promise.resolve(new HttpError("Nothing to download here"));
    },
    close: async () => {
      await Promise.resolve();
    },
  };
}

export function httpFailure(status: number): HttpError {
  return new HttpError(`The store answered ${status}`, status);
}

function answer(url: string, reply: Reply = NOT_FOUND): HttpResponse {
  if (reply instanceof Error) {
    throw reply;
  }
  const { status, body = "" } = typeof reply === "string" ? { status: 200, body: reply } : reply;
  return { status, ok: status < 300, text: body, url };
}
