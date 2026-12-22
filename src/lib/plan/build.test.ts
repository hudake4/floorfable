import { describe, expect, it } from "vitest";
import { samplePlan } from "../sample.ts";
import { buildPlan, UnusablePlanError, wallPieces } from "./build.ts";
import type { RawPlan } from "./schema.ts";

const wall = (x1: number, y1: number, x2: number, y2: number) => ({
  start: { x: x1, y: y1 },
  end: { x: x2, y: y2 },
  thickness: 10,
  exterior: true,
});

/** A 10 m by 5 m room at 100 pixels to the metre. */
const box = (changes: Partial<RawPlan> = {}): RawPlan => ({
  problem: null,
  dimensions: [{ meters: 10, start: { x: 0, y: 0 }, end: { x: 1000, y: 0 } }],
  estimated_width_meters: 99,
  walls: [wall(0, 0, 1000, 0), wall(1000, 0, 1000, 500), wall(1000, 500, 0, 500), wall(0, 500, 0, 0)],
  openings: [],
  rooms: [],
  notes: [],
  ...changes,
});

describe("buildPlan", () => {
  it("builds the sample apartment at its real size", () => {
    const plan = buildPlan(samplePlan);
    expect(plan.width).toBeCloseTo(40 * 0.3048);
    expect(plan.depth).toBeCloseTo(28 * 0.3048);
    expect(plan.scale.source).toBe("measured");
    expect(plan.warnings).toEqual([]);
    expect(plan.walls.flatMap((w) => w.openings)).toHaveLength(samplePlan.openings.length);
    expect(plan.rooms.reduce((sum, r) => sum + r.area, 0)).toBeCloseTo(plan.width * plan.depth);
  });

  it("takes the scale from printed measurements and shrugs off one misread", () => {
    const span = (meters: number, pixels: number) => ({ meters, start: { x: 0, y: 0 }, end: { x: pixels, y: 0 } });
    const plan = buildPlan(box({ dimensions: [span(10, 1000), span(5, 500), span(300, 300)] }));
    expect(plan.width).toBeCloseTo(10);
  });

  it("trusts overall measurements over room sizes that ignore wall thickness", () => {
    const span = (meters: number, pixels: number) => ({ meters, start: { x: 0, y: 0 }, end: { x: pixels, y: 0 } });
    const plan = buildPlan(box({ dimensions: [span(10, 1000), ...Array.from({ length: 6 }, () => span(3, 280))] }));
    expect(plan.width).toBeCloseTo(10);
    expect(plan.warnings).toEqual([]);
  });

  it("warns when the measurements contradict each other", () => {
    const span = (meters: number, pixels: number) => ({ meters, start: { x: 0, y: 0 }, end: { x: pixels, y: 0 } });
    const plan = buildPlan(box({ dimensions: [span(30, 1000), span(4, 400), span(4, 400), span(3, 300)] }));
    expect(plan.warnings.join()).toContain("don't agree");
  });

  it("falls back to the estimated width and says so", () => {
    const plan = buildPlan(box({ dimensions: [], estimated_width_meters: 8 }));
    expect(plan.width).toBeCloseTo(8);
    expect(plan.scale.source).toBe("estimated");
    expect(plan.warnings.join()).toContain("guess");
  });

  it("closes gaps at corners and squares up walls that are slightly off", () => {
    const plan = buildPlan(box({ walls: [wall(12, 4, 985, -4), wall(1000, 15, 1000, 480), wall(990, 500, 10, 500), wall(0, 490, 0, 10)] }));
    const [n, e, s, w] = plan.walls;
    expect(n!.end.x).toBeCloseTo(e!.start.x);
    expect(n!.end.z).toBeCloseTo(e!.start.z);
    expect(e!.end.z).toBeCloseTo(s!.start.z);
    expect(s!.end.x).toBeCloseTo(w!.start.x);
    expect(n!.start.z).toBeCloseTo(n!.end.z);
  });

  it("meets angled walls without bending them", () => {
    const plan = buildPlan(box({ walls: [wall(0, 0, 800, 0), wall(805, 5, 995, 195), wall(1000, 210, 1000, 500), wall(1000, 500, 0, 500), wall(0, 500, 0, 0)] }));
    const [n, cut, e] = plan.walls;
    expect(cut!.start.x).toBeCloseTo(n!.end.x);
    expect(cut!.start.z).toBeCloseTo(n!.end.z);
    expect(cut!.end.x).toBeCloseTo(e!.start.x);
    expect(cut!.end.x - cut!.start.x).toBeCloseTo(cut!.end.z - cut!.start.z);
  });

  it("puts an opening on the nearest wall", () => {
    const plan = buildPlan(box({ openings: [{ kind: "door", start: { x: 200, y: 504 }, end: { x: 290, y: 498 } }] }));
    const south = plan.walls[2]!;
    expect(south.openings).toHaveLength(1);
    expect(south.openings[0]!.from).toBeCloseTo(7.1);
    expect(south.openings[0]!.to).toBeCloseTo(8);
  });

  it("rejoins a wall that was traced in pieces around an opening", () => {
    const inner = (x1: number, x2: number) => ({ ...wall(x1, 250, x2, 250), exterior: false });
    const plan = buildPlan(box({ walls: [...box().walls, inner(0, 400), inner(550, 1000)], openings: [{ kind: "passage", start: { x: 400, y: 250 }, end: { x: 550, y: 250 } }] }));
    expect(plan.walls).toHaveLength(5);
    expect(plan.walls[4]!.length).toBeCloseTo(10);
    expect(plan.walls[4]!.openings).toEqual([{ kind: "passage", from: expect.closeTo(4), to: expect.closeTo(5.5) }]);
    expect(plan.warnings).toEqual([]);
  });

  it("runs a wall across an opening that reaches the next wall", () => {
    const plan = buildPlan(box({ walls: [...box().walls, wall(0, 250, 800, 250)], openings: [{ kind: "passage", start: { x: 800, y: 250 }, end: { x: 1000, y: 250 } }] }));
    expect(plan.walls[4]!.length).toBeCloseTo(10);
    expect(plan.walls[4]!.openings).toHaveLength(1);
  });

  it("reports doors that match no wall", () => {
    const plan = buildPlan(box({ openings: [{ kind: "door", start: { x: 400, y: 250 }, end: { x: 490, y: 250 } }] }));
    expect(plan.warnings.join()).toContain("1 door or window couldn't be matched");
  });

  it("rejects pictures that aren't usable floor plans", () => {
    expect(() => buildPlan(box({ problem: "This is a photo of a cat." }))).toThrow("This is a photo of a cat.");
    expect(() => buildPlan(box({ walls: [] }))).toThrow(UnusablePlanError);
  });
});

describe("wallPieces", () => {
  it("cuts a door to the floor and leaves a sill under a window", () => {
    const plan = buildPlan(
      box({
        openings: [
          { kind: "door", start: { x: 100, y: 0 }, end: { x: 200, y: 0 } },
          { kind: "window", start: { x: 400, y: 0 }, end: { x: 600, y: 0 } },
        ],
      }),
    );
    const pieces = wallPieces(plan.walls[0]!);
    const over = (x: number) => pieces.filter((p) => p.from < x && p.to > x);
    expect(over(1.5).map((p) => p.bottom)).toEqual([2.05]);
    expect(over(5).map((p) => [p.material, p.bottom])).toEqual([["wall", 0], ["glass", 0.9], ["wall", 2.05]]);
    expect(over(3).map((p) => [p.bottom, p.top])).toEqual([[0, 2.5]]);
  });
});
