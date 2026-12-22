import type { Logger } from "../log.ts";
import { message } from "../message.ts";
import type { CatalogReader } from "../read/types.ts";
import { ApiError } from "./api-error.ts";
import { respond } from "./respond.ts";

export type HealthOptions = { store: CatalogReader; staleAfterMs: number; now: () => number; log: Logger };

export async function checkHealth(path: string, options: HealthOptions): Promise<Response> {
  switch (path) {
    case "/health":
    case "/health/live": {
      return respond({ ok: true });
    }
    case "/health/ready": {
      return orUnreachable(options.log, async () => checkReady(options));
    }
    case "/health/ingestion": {
      return orUnreachable(options.log, async () => checkIngestion(options));
    }
    default: {
      throw new ApiError(404, "Not found.");
    }
  }
}

async function checkReady({ store }: HealthOptions): Promise<Response> {
  await store.ping();
  return respond({ ok: true });
}

async function checkIngestion({ store, staleAfterMs, now }: HealthOptions): Promise<Response> {
  const sources = await store.sources();
  const enabled = sources.filter((source) => source.enabled);
  const stale = enabled
    .filter(({ last_success_at: last }) => last === null || now() - last.getTime() > staleAfterMs)
    .map(({ id }) => id);
  const isFresh = stale.length === 0;
  return respond({ ok: isFresh, stale, fresh: enabled.length - stale.length }, isFresh ? 200 : 503);
}

async function orUnreachable(log: Logger, check: () => Promise<Response>): Promise<Response> {
  try {
    return await check();
  } catch (error) {
    log.error(`Health check failed: ${message(error)}`);
    return respond({ ok: false, error: "The database can't be reached." }, 503);
  }
}
