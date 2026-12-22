import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { CatalogDb } from "./db.ts";
import { Scheduler } from "./scheduler.ts";
import { recordingLog, source } from "./testing.ts";

const HOUR = 3_600_000;
const START = Date.parse("2026-12-01T00:00:00.000Z");

let db: CatalogDb;
let clock: number;
let ran: string[];
beforeEach(() => {
  db = new CatalogDb(":memory:");
  clock = START;
  ran = [];
});
afterEach(() => vi.useRealTimers());

const finishedRun = (id: string, status: "success" | "failed", at: number) => {
  const run = db.startRun(id, new Date(at - 1000).toISOString());
  db.finishRun(run, { status, seen: 0, saved: 0, skipped: 0, deactivated: 0, sized: 0, error: null }, new Date(at).toISOString());
};

function make(sources = [source({ id: "a" }), source({ id: "b" })], run?: (id: string) => Promise<unknown>) {
  return new Scheduler({
    db,
    sources,
    refreshMs: 6 * HOUR,
    retryMs: 0.5 * HOUR,
    now: () => clock,
    log: recordingLog(),
    run: async (s) => {
      ran.push(s.id);
      await run?.(s.id);
    },
  });
}

/** Lets queued work finish. */
const settle = () => new Promise((resolve) => setTimeout(resolve, 5));

describe("Scheduler", () => {
  it("reads stores that have never been read, one after the other", async () => {
    const order: string[] = [];
    let release!: () => void;
    const scheduler = make(undefined, async (id) => {
      order.push(`start ${id}`);
      if (id === "a") await new Promise<void>((resolve) => (release = resolve));
      order.push(`end ${id}`);
    });
    scheduler.check();
    await settle();
    expect(order).toEqual(["start a"]);
    expect(scheduler.status()).toEqual({ running: "a", queued: ["b"] });
    release();
    await settle();
    expect(order).toEqual(["start a", "end a", "start b", "end b"]);
    expect(scheduler.status()).toEqual({ running: null, queued: [] });
  });

  it("waits out the refresh time after a good run", () => {
    const scheduler = make();
    finishedRun("a", "success", START);
    clock = START + 5 * HOUR;
    expect(scheduler.isDue(source({ id: "a" }))).toBe(false);
    clock = START + 6 * HOUR;
    expect(scheduler.isDue(source({ id: "a" }))).toBe(true);
  });

  it("tries again sooner after a run that failed", () => {
    const scheduler = make();
    finishedRun("a", "failed", START);
    clock = START + 0.4 * HOUR;
    expect(scheduler.isDue(source({ id: "a" }))).toBe(false);
    clock = START + 0.5 * HOUR;
    expect(scheduler.isDue(source({ id: "a" }))).toBe(true);
  });

  it("only reads stores that are due and switched on", async () => {
    const scheduler = make([source({ id: "a" }), source({ id: "b" }), source({ id: "c", enabled: false })]);
    finishedRun("a", "success", START);
    clock = START + HOUR;
    scheduler.check();
    await settle();
    expect(ran).toEqual(["b"]);
  });

  it("doesn't start a store that is still being read", () => {
    db.startRun("a", new Date(START).toISOString());
    expect(make().isDue(source({ id: "a" }))).toBe(false);
  });

  it("lines up a refresh whenever asked, due or not, without doubling up", async () => {
    const scheduler = make();
    finishedRun("a", "success", START);
    finishedRun("b", "success", START);
    expect(scheduler.refresh("a")).toEqual(["a"]);
    expect(scheduler.refresh("a")).toEqual([]);
    await settle();
    expect(ran).toEqual(["a"]);
    expect(scheduler.refresh()).toEqual(["a", "b"]);
    await settle();
    expect(ran).toEqual(["a", "a", "b"]);
  });

  it("won't refresh a store that is switched off or unknown", () => {
    const scheduler = make([source({ id: "a", enabled: false })]);
    expect(scheduler.refresh("a")).toEqual([]);
    expect(scheduler.refresh("zzz")).toEqual([]);
  });

  it("keeps going after a store throws", async () => {
    const scheduler = make(undefined, async (id) => {
      if (id === "a") throw new Error("boom");
    });
    scheduler.check();
    await settle();
    expect(ran).toEqual(["a", "b"]);
  });

  it("says when each store will next be read", () => {
    const scheduler = make();
    expect(scheduler.nextRunAt(source({ id: "a" }))).toBe(new Date(START).toISOString());
    finishedRun("a", "success", START);
    expect(scheduler.nextRunAt(source({ id: "a" }))).toBe(new Date(START + 6 * HOUR).toISOString());
    expect(scheduler.nextRunAt(source({ id: "a", enabled: false }))).toBeNull();
  });

  it("checks on a timer once started, and stops cleanly", async () => {
    vi.useFakeTimers();
    const scheduler = new Scheduler({ db, sources: [source({ id: "a" })], refreshMs: HOUR, retryMs: HOUR, log: recordingLog(), now: () => clock, checkEveryMs: 1000, run: async (s) => void ran.push(s.id) });
    scheduler.start();
    await vi.advanceTimersByTimeAsync(10);
    expect(ran).toEqual(["a"]);
    finishedRun("a", "success", START);
    clock = START + 2 * HOUR;
    await vi.advanceTimersByTimeAsync(1000);
    expect(ran).toEqual(["a", "a"]);
    await scheduler.stop();
    clock = START + 10 * HOUR;
    await vi.advanceTimersByTimeAsync(5000);
    expect(ran).toEqual(["a", "a"]);
  });

  it("lets the store being read finish before it stops", async () => {
    let release!: () => void;
    const scheduler = make(undefined, () => new Promise<void>((resolve) => (release = resolve)));
    scheduler.check();
    await settle();
    let stopped = false;
    const stopping = scheduler.stop().then(() => (stopped = true));
    await settle();
    expect(stopped).toBe(false);
    release();
    await stopping;
    // The one waiting its turn was dropped rather than started.
    expect(ran).toEqual(["a"]);
  });
});
