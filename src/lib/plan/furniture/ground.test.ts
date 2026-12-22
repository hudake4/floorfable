import { describe, expect, it } from "vitest";

import { findFaults } from "../../../test/furniture-faults.ts";
import { around, rect } from "../../../test/homes.ts";
import type { Corner } from "../../../test/homes.ts";
import { drawHome, spotIn } from "../../../test/turned-homes.ts";
import { walkAbout } from "../../../test/walk-about.ts";
import { itemAt } from "../../item-at.ts";
import { distance } from "../geometry.ts";
import type { Spot } from "../geometry.ts";
import type { Plan } from "../model.ts";
import type { RoomKind } from "../schema.ts";
import { findBarriers, findStart, step } from "../walk.ts";
import type { Barrier } from "../walk.ts";
import { furnish } from "./furnish.ts";
import { furnitureBarriers } from "./solid.ts";

type Closet = { kind: RoomKind; width: number; degrees: number; gap: number; top: number };
type ClosetHome = { plan: Plan; before: Spot; beyond: Spot };

const DEPTH = 4.2;
const PASSAGE_LENGTH = 1.3;
const WALL_THICKNESS = 0.12;
const NARROW_GAPS = [0.37, 0.42, 0.5, 0.57, 0.65];
const KINDS: RoomKind[] = ["bedroom", "living", "office", "kitchen", "dining"];

function closetHome({ kind, width, degrees, gap, top }: Closet): ClosetHome {
  const far = width + PASSAGE_LENGTH;
  const end = width + 3;
  const bottom = top + gap + WALL_THICKNESS;
  const outline: Corner[] = [
    [0, 0],
    [width, 0],
    [width, top],
    [far, top],
    [far, 0],
    [end, 0],
    [end, DEPTH],
    [far, DEPTH],
    [far, bottom],
    [width, bottom],
    [width, DEPTH],
    [0, DEPTH],
  ];
  const plan = drawHome(
    {
      walls: around(outline),
      rooms: [
        ["Room", kind, ...rect(0, 0, width, DEPTH)],
        ["Closet", "closet", ...rect(far, 0, end, DEPTH)],
      ],
    },
    degrees,
  );
  const spotAt = spotIn([end, DEPTH], degrees);
  const middle = (top + bottom) / 2;
  return { plan, before: spotAt(width - 0.5, middle), beyond: spotAt(far + 0.6, middle) };
}

const arrives = (from: Spot, to: Spot, barriers: Barrier[]) =>
  distance(step(from, { x: to.x - from.x, z: to.z - from.z }, barriers), to) < 0.05;

function tryToEnter({ plan, before, beyond }: ClosetHome) {
  const walls = findBarriers(plan);
  const solid = [...walls, ...furnitureBarriers(furnish(plan))];
  const { at } = findStart(plan, solid);
  const canLineUp = walkAbout(plan, at, solid).some(
    (spot) => distance(spot, before) < 0.3 && arrives(spot, before, solid),
  );
  return {
    bare: arrives(at, before, walls) && arrives(before, beyond, walls),
    furnished: canLineUp && arrives(before, beyond, solid),
  };
}

const closetsTurnedBy = (degrees: number): Closet[] =>
  NARROW_GAPS.flatMap((gap) => [0.2, 1.6, 2.95, DEPTH - gap - 0.3].map((top) => ({ gap, top }))).map(
    ({ gap, top }, index) => ({
      kind: itemAt(KINDS, (degrees + index) % KINDS.length),
      width: (degrees + index + 1) % 3 === 0 ? 2.6 : 4,
      degrees,
      gap,
      top,
    }),
  );

describe("ways through that nobody marked", () => {
  it("leaves a slanted, narrow closet entrance open that a desk used to block", () => {
    const home = closetHome({ kind: "bedroom", width: 4, degrees: (0.4 * 180) / Math.PI, gap: 0.57, top: 2.95 });
    const pieces = furnish(home.plan);

    expect(pieces.map(({ type }) => type)).toStrictEqual(expect.arrayContaining(["double-bed", "wardrobe", "desk"]));
    expect(findFaults(home.plan, pieces)).toStrictEqual([]);
    expect(tryToEnter(home)).toStrictEqual({ bare: true, furnished: true });
  });

  it.each([0, 17, 23, 35, 45, 68])("never shuts a closet off in a home turned by %i degrees", (degrees) => {
    const closets = closetsTurnedBy(degrees);
    const results = closets.map((closet) => ({ ...closet, ...tryToEnter(closetHome(closet)) }));

    expect(results).toStrictEqual(closets.map((closet) => ({ ...closet, bare: true, furnished: true })));
  });
});
