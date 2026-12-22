import type { HttpClient, HttpResponse } from "../http-types.ts";

export type OpenedPage = { url: string; response: HttpResponse } | { url: string; problem: unknown };

export async function* openPages(http: HttpClient, urls: readonly string[]): AsyncGenerator<OpenedPage> {
  for (const url of urls) {
    yield openPage(http, url);
  }
}

export async function openPage(http: HttpClient, url: string): Promise<OpenedPage> {
  try {
    return { url, response: await http.get(url, { accept: "text/html" }) };
  } catch (error) {
    return { url, problem: error };
  }
}
