import type { Source } from "../config.ts";
import type { HttpClient } from "../http.ts";
import type { Logger } from "../log.ts";
import type { RawProduct } from "../types.ts";

export interface AdapterContext {
  source: Source;
  http: HttpClient;
  log: Logger;
}

/** What an adapter knows about its own reading once it is done. */
export interface ScanReport {
  /** Whether it saw everything the store lists. Only then may products it didn't mention be taken as gone. */
  complete: boolean;
  /** Why not, if not. */
  reason?: string;
  /** Products the store still lists but that couldn't be read this time. They are left as they are. */
  stillListed: string[];
}

/** Reads every product a store offers, one at a time so they can be saved as they arrive. */
export type Adapter = (context: AdapterContext) => AsyncGenerator<RawProduct, ScanReport>;

/** Statuses that mean "go away" rather than "that page is missing". */
export const isBlocked = (status: number) => status === 401 || status === 403 || status === 407 || status === 429;
/** This many refusals in a row mean the store is blocking us, and going on would only make it worse. */
export const MAX_BLOCKED_IN_A_ROW = 5;
