import type { Source } from "../config.ts";
import type { HttpClient } from "../http.ts";
import type { Logger } from "../log.ts";
import type { RawProduct } from "../types.ts";

export interface AdapterContext {
  source: Source;
  http: HttpClient;
  log: Logger;
}

/**
 * Reads every product a store offers, one at a time so they can be saved as they arrive.
 * An adapter that throws has not seen the whole store, so nothing it didn't mention is treated as gone.
 */
export type Adapter = (context: AdapterContext) => AsyncGenerator<RawProduct>;

/** Whether an address belongs to the store being read. Product pages that point somewhere else are ignored. */
export function sameSite(url: string, baseUrl: string): boolean {
  try {
    const bare = (host: string) => host.replace(/^www\./, "");
    return bare(new URL(url).host) === bare(new URL(baseUrl).host);
  } catch {
    return false;
  }
}
