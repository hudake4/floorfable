import { itemAt } from "../../item-at.ts";
import { distanceToBox, isNear } from "../box.ts";
import type { Box } from "../box.ts";
import { spotBetween } from "../geometry.ts";
import type { Spot } from "../geometry.ts";
import type { Outdoors } from "./outdoors.ts";
import type { Undo } from "./undo.ts";

type Solid = { box: Box; reach: number; run: number };
type Touch = { at: Spot; solids: Solid[] };
type FindTouch = (at: Spot) => Touch;

const OUTDOORS_RUN = 0;
const OUTDOORS: Solid = {
  box: { at: { x: Infinity, z: Infinity }, along: { x: 1, z: 0 }, width: 0, depth: 0 },
  reach: 0,
  run: OUTDOORS_RUN,
};
const CLOSEST_LOOKS = 8;

export class Runs {
  private solids: Solid[] = [];
  private lastRun = OUTDOORS_RUN;
  private readonly outdoors: Outdoors | null;

  constructor(walls: Box[], reach: number, outdoors: Outdoors | null) {
    this.outdoors = outdoors;
    for (const wall of walls) {
      this.add(wall, reach);
    }
  }

  add(box: Box, reach: number): Undo {
    const before = this.solids;
    const met = new Set(this.solidsNear(box, reach).map(({ run }) => run));
    if (this.outdoors?.isNear(box, reach) === true) {
      met.add(OUTDOORS_RUN);
    }
    const run = met.has(OUTDOORS_RUN) ? OUTDOORS_RUN : this.startRun();
    const joined = before.map((solid) => (met.has(solid.run) ? { ...solid, run } : solid));
    this.solids = [...joined, { box, reach, run }];
    return () => {
      this.solids = before;
    };
  }

  wouldCutOff(box: Box, reach: number, edge: Spot[]): boolean {
    const near = this.solidsNear(box, reach);
    const touchAt = (at: Spot): Touch => {
      const solids = near.filter((solid) => distanceToBox(at, solid.box) < solid.reach);
      return { at, solids: this.outdoors?.covers(at) === true ? [...solids, OUTDOORS] : solids };
    };
    const touches = edge.map((at) => touchAt(at));
    const runsTouched = touches
      .filter((touch, index) => touch.solids.length > 0 && !isUnbroken(itemAt(touches, index - 1), touch, touchAt))
      .map(({ solids }) => itemAt(solids, 0).run);
    return new Set(runsTouched).size < runsTouched.length;
  }

  private startRun(): number {
    this.lastRun += 1;
    return this.lastRun;
  }

  private solidsNear(box: Box, reach: number): Solid[] {
    return this.solids.filter((solid) => isNear(box, solid.box, reach + solid.reach));
  }
}

function isUnbroken(from: Touch, to: Touch, touchAt: FindTouch, looks = CLOSEST_LOOKS): boolean {
  if (from.solids.some((solid) => to.solids.includes(solid))) {
    return true;
  }
  if (from.solids.length === 0 || to.solids.length === 0 || looks === 0) {
    return false;
  }
  const middle = touchAt(spotBetween(from.at, to.at, 0.5));
  return isUnbroken(from, middle, touchAt, looks - 1) && isUnbroken(middle, to, touchAt, looks - 1);
}
