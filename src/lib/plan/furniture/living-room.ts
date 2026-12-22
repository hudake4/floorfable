import { facing, footprint } from "../box.ts";
import type { Room } from "../model.ts";
import { away } from "../path.ts";
import { FURNITURE } from "./catalog.ts";
import type { Piece } from "./catalog.ts";
import { addInCorner, addPlant, addTable } from "./extras.ts";
import type { Layout } from "./layout.ts";
import { placesAlongWalls } from "./places.ts";
import type { Place } from "./places.ts";
import { addBest, addBestGroup, addTogether } from "./placing.ts";
import { facesOpeningView, inFrontOf, nextTo, pose, SIDES } from "./poses.ts";

type ScoredScreen = { screen: Piece; score: number };

const NEAREST_SCREEN = 2;
const FURTHEST_SCREEN = 7;
const BEST_VIEWING_DISTANCE = 3.4;
const FURTHEST_ASIDE = 0.6;
const FACE_TO_FACE = -0.95;
const LEG_ROOM = 0.42;
const SMALLEST_ROOM_FOR_TWO_ARMCHAIRS = 24;
const SMALLEST_ROOM_FOR_LARGE_TABLE = 18;
const SMALLEST_ROOM_FOR_BOOKCASE = 12;

export function furnishLivingRoom(layout: Layout, room: Room, needsTable: boolean): void {
  const sofa = addSofa(layout, room);
  if (sofa) {
    addAroundSofa(layout, room, sofa);
  }
  if (needsTable) {
    const isLarge = room.area > SMALLEST_ROOM_FOR_LARGE_TABLE;
    addTable(layout, room, isLarge ? ["table-for-four", "table-for-two"] : ["table-for-two"]);
  }
  if (room.area > SMALLEST_ROOM_FOR_BOOKCASE) {
    addInCorner(layout, room, "bookcase");
  }
  addPlant(layout, room);
}

function addSofa(layout: Layout, room: Room): Piece | null {
  const sofas = placesAlongWalls(layout, room, "sofa");
  const screens = placesAlongWalls(layout, room, "television");
  const pairs = sofas.flatMap(({ piece: sofa, fromMiddle }) => {
    const best = findBestScreen(layout, sofa, screens);
    if (!best) {
      return [];
    }
    const score = best.score - fromMiddle * 0.5 + layout.awayFromDoors(sofa) * 0.15 + facesOpeningView(sofa) * 0.4;
    return [{ pieces: [sofa, best.screen], sofa, score }];
  });
  return (
    addBestGroup(layout, pairs)?.sofa ??
    addBest(
      layout,
      sofas.map(({ piece, fromMiddle }) => ({ piece, score: -fromMiddle })),
    )
  );
}

function findBestScreen(layout: Layout, sofa: Piece, screens: Place[]): ScoredScreen | null {
  let best: ScoredScreen | null = null;
  for (const place of screens) {
    const score = scoreScreen(sofa, place);
    const isBetter = score !== null && (best === null || score > best.score);
    if (isBetter && layout.canSee(sofa.at, place.piece.at)) {
      best = { screen: place.piece, score };
    }
  }
  return best;
}

function scoreScreen(sofa: Piece, { piece: screen, fromMiddle }: Place): number | null {
  const look = facing(sofa.angle);
  const back = facing(screen.angle);
  const x = screen.at.x - sofa.at.x;
  const z = screen.at.z - sofa.at.z;
  const ahead = x * look.x + z * look.z;
  const aside = Math.abs(x * look.z - z * look.x);
  const isInView = ahead >= NEAREST_SCREEN && ahead <= FURTHEST_SCREEN && aside <= FURTHEST_ASIDE;
  if (!isInView || look.x * back.x + look.z * back.z > FACE_TO_FACE) {
    return null;
  }
  return -aside * 1.5 - Math.abs(ahead - BEST_VIEWING_DISTANCE) * 0.35 - fromMiddle * 0.1;
}

function addAroundSofa(layout: Layout, room: Room, sofa: Piece): void {
  const table = inFrontOf(sofa, "coffee-table", LEG_ROOM);
  if (addTogether(layout, [table], room)) {
    addArmchairs(layout, room, table);
  }
  SIDES.some((side) => addTogether(layout, [nextTo(sofa, "floor-lamp", side, 0.08)], room));
}

function addArmchairs(layout: Layout, room: Room, table: Piece): void {
  const { along } = footprint(table);
  const chairs = SIDES.map((side) => {
    const out = side * (table.width / 2 + 0.4 + FURNITURE.armchair.depth / 2);
    return pose("armchair", away(table.at, along, out), table.angle - (side * Math.PI) / 2);
  })
    .toSorted((first, second) => layout.awayFromDoors(second) - layout.awayFromDoors(first))
    .filter((chair) => layout.fits(chair, room));
  for (const chair of chairs.slice(0, room.area > SMALLEST_ROOM_FOR_TWO_ARMCHAIRS ? 2 : 1)) {
    addTogether(layout, [chair], room);
  }
}
