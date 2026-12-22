import { setTimeout as delay } from "node:timers/promises";

export async function pause(ms: number, signal: AbortSignal): Promise<boolean> {
  try {
    return await delay(ms, true, { signal });
  } catch {
    return false;
  }
}
