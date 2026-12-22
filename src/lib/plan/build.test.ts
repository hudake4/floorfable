import { describe, expect, it } from "vitest";

import { itemAt } from "../item-at.ts";
import { samplePlan } from "../sample.ts";
import { buildPlan, UnusablePlanError } from "./build.ts";
import type { RawPlan } from "./schema.ts";

const wall = (x1: number, y1: number, x2: number, y2: number) => ({
  start: { x: x1, y: y1 },
  end: { x: x2, y: y2 },
  thickness: 10,
  exterior: true,
});

const span = (meters: number, pixels: number) => ({ meters, start: { x: 0, y: 0 }, end: { x: pixels, y: 0 } });

const innerWall = (fromX: number, toX: number) => ({ ...wall(fromX, 250, toX, 250), exterior: false });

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
    expect(plan.warnings).toStrictEqual([]);
    expect(plan.walls.flatMap(({ openings }) => openings)).toHaveLength(samplePlan.openings.length);
    expect(plan.rooms.reduce((sum, { area }) => sum + area, 0)).toBeCloseTo(plan.width * plan.depth);
  });

  it("takes the scale from printed measurements and shrugs off one misread", () => {
    const plan = buildPlan(box({ dimensions: [span(10, 1000), span(5, 500), span(300, 300)] }));

    expect(plan.width).toBeCloseTo(10);
  });

  it("trusts overall measurements over room sizes that ignore wall thickness", () => {
    const plan = buildPlan(box({ dimensions: [span(10, 1000), ...Array.from({ length: 6 }, () => span(3, 280))] }));

    expect(plan.width).toBeCloseTo(10);
    expect(plan.warnings).toStrictEqual([]);
  });

  it("warns when the measurements contradict each other", () => {
    const plan = buildPlan(box({ dimensions: [span(30, 1000), span(4, 400), span(4, 400), span(3, 300)] }));

    expect(plan.warnings.join(",")).toContain("don't agree");
  });

  it("falls back to the estimated width and says so", () => {
    const plan = buildPlan(box({ dimensions: [], estimated_width_meters: 8 }));

    expect(plan.width).toBeCloseTo(8);
    expect(plan.scale.source).toBe("estimated");
    expect(plan.warnings.join(",")).toContain("guess");
  });

  it("closes gaps at corners and squares up walls that are slightly off", () => {
    const plan = buildPlan(
      box({ walls: [wall(12, 4, 985, -4), wall(1000, 15, 1000, 480), wall(990, 500, 10, 500), wall(0, 490, 0, 10)] }),
    );
    const north = itemAt(plan.walls, 0);
    const east = itemAt(plan.walls, 1);
    const south = itemAt(plan.walls, 2);
    const west = itemAt(plan.walls, 3);

    expect(north.end.x).toBeCloseTo(east.start.x);
    expect(north.end.z).toBeCloseTo(east.start.z);
    expect(east.end.z).toBeCloseTo(south.start.z);
    expect(south.end.x).toBeCloseTo(west.start.x);
    expect(north.start.z).toBeCloseTo(north.end.z);
  });

  it("meets angled walls without bending them", () => {
    const plan = buildPlan(
      box({
        walls: [
          wall(0, 0, 800, 0),
          wall(805, 5, 995, 195),
          wall(1000, 210, 1000, 500),
          wall(1000, 500, 0, 500),
          wall(0, 500, 0, 0),
        ],
      }),
    );
    const north = itemAt(plan.walls, 0);
    const cut = itemAt(plan.walls, 1);
    const east = itemAt(plan.walls, 2);

    expect(cut.start.x).toBeCloseTo(north.end.x);
    expect(cut.start.z).toBeCloseTo(north.end.z);
    expect(cut.end.x).toBeCloseTo(east.start.x);
    expect(cut.end.x - cut.start.x).toBeCloseTo(cut.end.z - cut.start.z);
  });

  it("puts an opening on the nearest wall", () => {
    const plan = buildPlan(box({ openings: [{ kind: "door", start: { x: 200, y: 504 }, end: { x: 290, y: 498 } }] }));
    const south = itemAt(plan.walls, 2);
    const opening = itemAt(south.openings, 0);

    expect(south.openings).toHaveLength(1);
    expect(opening.from).toBeCloseTo(7.1);
    expect(opening.to).toBeCloseTo(8);
  });

  it("rejoins a wall that was traced in pieces around an opening", () => {
    const plan = buildPlan(
      box({
        walls: [...box().walls, innerWall(0, 400), innerWall(550, 1000)],
        openings: [{ kind: "passage", start: { x: 400, y: 250 }, end: { x: 550, y: 250 } }],
      }),
    );

    const rejoined = itemAt(plan.walls, 4);

    expect(plan.walls).toHaveLength(5);
    expect(rejoined.length).toBeCloseTo(10);
    expect(rejoined.openings).toHaveLength(1);

    const passage = itemAt(rejoined.openings, 0);

    expect(passage.kind).toBe("passage");
    expect(passage.from).toBeCloseTo(4);
    expect(passage.to).toBeCloseTo(5.5);
    expect(plan.warnings).toStrictEqual([]);
  });

  it("runs a wall across an opening that reaches the next wall", () => {
    const plan = buildPlan(
      box({
        walls: [...box().walls, wall(0, 250, 800, 250)],
        openings: [{ kind: "passage", start: { x: 800, y: 250 }, end: { x: 1000, y: 250 } }],
      }),
    );

    expect(plan.walls[4]?.length).toBeCloseTo(10);
    expect(plan.walls[4]?.openings).toHaveLength(1);
  });

  it("reports doors that match no wall", () => {
    const plan = buildPlan(box({ openings: [{ kind: "door", start: { x: 400, y: 250 }, end: { x: 490, y: 250 } }] }));

    expect(plan.warnings.join(",")).toContain("1 door or window couldn't be matched");
  });

  it("rejects pictures that aren't usable floor plans", () => {
    expect(() => buildPlan(box({ problem: "This is a photo of a cat." }))).toThrow("This is a photo of a cat.");
    expect(() => buildPlan(box({ walls: [] }))).toThrow(UnusablePlanError);
  });
});
