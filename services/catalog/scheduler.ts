import type { Source } from "./config.ts";
import type { CatalogDb } from "./db.ts";
import type { Logger } from "./log.ts";

export interface SchedulerOptions {
  db: CatalogDb;
  sources: Source[];
  /** How long after a good run a store is read again. */
  refreshMs: number;
  /** How long after a run that didn't finish a store is tried again. */
  retryMs: number;
  /** Reads one store. Failures should be recorded by the caller, not thrown, but a throw won't stop the schedule. */
  run: (source: Source) => Promise<unknown>;
  log: Logger;
  now?: () => number;
  /** How often to look for stores that are due. */
  checkEveryMs?: number;
}

export interface SchedulerStatus {
  running: string | null;
  queued: string[];
}

/**
 * Keeps the catalog fresh. Stores are read one at a time, so the service never hits several shops at once
 * and a slow shop can't pile up copies of itself.
 */
export class Scheduler {
  private queue: string[] = [];
  private current: string | null = null;
  private draining: Promise<void> | null = null;
  private timer: ReturnType<typeof setInterval> | null = null;
  private stopped = false;
  private readonly now: () => number;
  private readonly byId: Map<string, Source>;
  private readonly options: SchedulerOptions;

  constructor(options: SchedulerOptions) {
    this.options = options;
    this.now = options.now ?? Date.now;
    this.byId = new Map(options.sources.map((source) => [source.id, source]));
  }

  /** Starts checking. Stores that have never been read, or are overdue, are read straight away. */
  start() {
    this.stopped = false;
    this.check();
    this.timer = setInterval(() => this.check(), this.options.checkEveryMs ?? 60_000);
    // Waiting on the next check shouldn't keep the process alive by itself.
    this.timer.unref?.();
  }

  /** Stops scheduling and waits for the store being read right now to finish its step. */
  async stop() {
    this.stopped = true;
    if (this.timer) clearInterval(this.timer);
    this.timer = null;
    this.queue = [];
    await this.draining;
  }

  isDue(source: Source): boolean {
    const last = this.options.db.lastRun(source.id);
    if (!last) return true;
    if (!last.finishedAt) return false;
    const wait = last.status === "success" ? this.options.refreshMs : this.options.retryMs;
    return this.now() >= Date.parse(last.finishedAt) + wait;
  }

  /** When a store will next be read, or null if it is being read or waiting its turn. */
  nextRunAt(source: Source): string | null {
    if (!source.enabled || this.current === source.id || this.queue.includes(source.id)) return null;
    const last = this.options.db.lastRun(source.id);
    if (!last) return new Date(this.now()).toISOString();
    if (!last.finishedAt) return null;
    const wait = last.status === "success" ? this.options.refreshMs : this.options.retryMs;
    return new Date(Math.max(this.now(), Date.parse(last.finishedAt) + wait)).toISOString();
  }

  /** Lines up every store that is due. */
  check() {
    if (this.stopped) return;
    for (const source of this.byId.values()) if (source.enabled && this.isDue(source)) this.enqueue(source.id);
    this.drain();
  }

  /** Reads stores now, whether or not they are due. Returns the ones that were lined up. */
  refresh(sourceId?: string): string[] {
    const wanted = sourceId ? [sourceId] : [...this.byId.values()].filter((s) => s.enabled).map((s) => s.id);
    const queued = wanted.filter((id) => this.enqueue(id));
    this.drain();
    return queued;
  }

  status(): SchedulerStatus {
    return { running: this.current, queued: [...this.queue] };
  }

  private enqueue(id: string): boolean {
    if (this.stopped || this.current === id || this.queue.includes(id) || !this.byId.get(id)?.enabled) return false;
    this.queue.push(id);
    return true;
  }

  private drain() {
    if (this.draining || this.queue.length === 0) return;
    this.draining = (async () => {
      try {
        for (let id = this.queue.shift(); id && !this.stopped; id = this.queue.shift()) {
          this.current = id;
          try {
            await this.options.run(this.byId.get(id)!);
          } catch (error) {
            this.options.log.error(`${id}: ${error instanceof Error ? error.message : error}`);
          } finally {
            this.current = null;
          }
        }
      } finally {
        this.draining = null;
      }
    })();
  }
}
