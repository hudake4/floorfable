import type { Sleep } from "./http-types.ts";

export class HostPace {
  private readonly nextSlot = new Map<string, number>();
  private readonly crawlDelay = new Map<string, number>();
  private readonly delayMs: number;
  private readonly sleep: Sleep;
  private readonly signal: AbortSignal | undefined;

  constructor(delayMs: number, sleep: Sleep, signal?: AbortSignal) {
    this.delayMs = delayMs;
    this.sleep = sleep;
    this.signal = signal;
  }

  slowDown(host: string, crawlDelayMs: number): void {
    this.crawlDelay.set(host, crawlDelayMs);
  }

  async takeTurn(host: string): Promise<void> {
    const gap = Math.max(this.delayMs, this.crawlDelay.get(host) ?? 0);
    const start = Math.max(Date.now(), this.nextSlot.get(host) ?? 0);
    this.nextSlot.set(host, start + gap);
    const wait = start - Date.now();
    if (wait > 0) {
      await this.sleep(wait, this.signal);
    }
  }
}
