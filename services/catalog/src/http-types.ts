import type { Dispatcher } from "undici";

export type HttpResponse = { status: number; ok: boolean; text: string; url: string };

export type BinaryResponse = { status: number; ok: boolean; bytes: Buffer; url: string };

export type HttpClient = {
  get: (url: string, options?: { accept?: string }) => Promise<HttpResponse>;
  download: (url: string, options: { accept?: string; maxBytes: number }) => Promise<BinaryResponse>;
  close: () => Promise<void>;
};

export type WebBody = AsyncIterable<unknown> & { cancel: () => Promise<void> };

export type WebResponse = {
  status: number;
  headers: { get: (name: string) => string | null };
  body: WebBody | null;
};

export type FetchInit = {
  headers: Record<string, string>;
  signal: AbortSignal;
  redirect: "manual";
  dispatcher?: Dispatcher;
};

export type FetchLike = (url: URL, init: FetchInit) => Promise<WebResponse>;

export type Sleep = (ms: number, signal?: AbortSignal) => Promise<unknown>;

export type FetcherOptions = {
  userAgent: string;
  delayMs: number;
  timeoutMs?: number;
  retries?: number;
  maxBytes?: number;
  signal?: AbortSignal | undefined;
  fetch?: FetchLike;
  sleep?: Sleep;
};
