/**
 * Remembers answers for a short while. Entries go stale by age alone, so every copy of the API catches up with the
 * database within the time limit without having to be told. The interface is asynchronous and holds plain data so that
 * a shared cache such as Valkey can stand in for this one.
 */

export type CachedAnswer = {
  body: string;
  etag: string;
  /** When it was made, in milliseconds since 1970. */
  madeAt: number;
};

export type ResponseCache = {
  get(key: string): Promise<CachedAnswer | null>;
  set(key: string, answer: CachedAnswer, ttlMs: number): Promise<void>;
};

export class MemoryCache implements ResponseCache {
  private readonly entries = new Map<string, { answer: CachedAnswer; expiresAt: number }>();
  private readonly maxEntries: number;
  private readonly now: () => number;

  constructor(maxEntries = 500, now: () => number = Date.now) {
    this.maxEntries = maxEntries;
    this.now = now;
  }

  async get(key: string) {
    const entry = this.entries.get(key);
    if (!entry) {
      return null;
    }
    this.entries.delete(key);
    if (entry.expiresAt <= this.now()) {
      return null;
    }
    // Putting it back moves it to the end, so the first entry is always the one unused for longest.
    this.entries.set(key, entry);
    return entry.answer;
  }

  async set(key: string, answer: CachedAnswer, ttlMs: number) {
    if (ttlMs <= 0) {
      return;
    }
    this.entries.delete(key);
    this.entries.set(key, { answer, expiresAt: this.now() + ttlMs });
    if (this.entries.size > this.maxEntries) {
      this.entries.delete(this.entries.keys().next().value!);
    }
  }
}
