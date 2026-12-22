export type CachedAnswer = { body: string; etag: string; madeAt: number };

export type ResponseCache = {
  get: (key: string) => CachedAnswer | null | Promise<CachedAnswer | null>;
  set: (key: string, answer: CachedAnswer, ttlMs: number) => unknown;
};

type Entry = { answer: CachedAnswer; expiresAt: number };

export class MemoryCache implements ResponseCache {
  private readonly entries = new Map<string, Entry>();
  private readonly maxEntries: number;
  private readonly now: () => number;

  constructor(maxEntries = 500, now: () => number = Date.now) {
    this.maxEntries = maxEntries;
    this.now = now;
  }

  get(key: string): CachedAnswer | null {
    const entry = this.entries.get(key);
    if (!entry || entry.expiresAt <= this.now()) {
      this.entries.delete(key);
      return null;
    }
    this.keepAsNewest(key, entry);
    return entry.answer;
  }

  set(key: string, answer: CachedAnswer, ttlMs: number): void {
    if (ttlMs > 0) {
      this.keepAsNewest(key, { answer, expiresAt: this.now() + ttlMs });
      this.dropOldest();
    }
  }

  private keepAsNewest(key: string, entry: Entry): void {
    this.entries.delete(key);
    this.entries.set(key, entry);
  }

  private dropOldest(): void {
    const [oldest] = this.entries.keys();
    if (this.entries.size > this.maxEntries && oldest !== undefined) {
      this.entries.delete(oldest);
    }
  }
}
