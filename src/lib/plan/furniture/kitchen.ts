import { itemAt } from "../../item-at.ts";
import { cornersOf, facing, footprint } from "../box.ts";
import { distance } from "../geometry.ts";
import type { Room } from "../model.ts";
import type { FurnitureType, Piece } from "./catalog.ts";
import { addInCorner, addTable } from "./extras.ts";
import type { Layout } from "./layout.ts";
import { addBestGroup, addTogether } from "./placing.ts";
import { rowsAlongWalls, rowsRoundCorner } from "./rows.ts";
import type { Row } from "./rows.ts";

const LINE_UPS: FurnitureType[][][] = [
  [
    ["fridge", "counter", "sink", "drawers", "stove", "counter"],
    ["fridge", "sink", "drawers", "stove", "counter"],
    ["counter", "sink", "drawers", "stove", "counter"],
  ],
  [
    ["fridge", "sink", "counter", "stove"],
    ["sink", "drawers", "stove", "counter"],
  ],
  [
    ["fridge", "sink", "stove"],
    ["sink", "drawers", "stove"],
  ],
  [["sink", "stove"]],
  [["sink"]],
];
const ROUND_THE_CORNER: FurnitureType[][] = [["counter", "drawers", "counter"], ["drawers", "counter"], ["counter"]];
const IN_CORNER = 0.01;
const SQUARE_ENOUGH = 0.1;
const CORNERS_MEET = 0.1;

export function furnishKitchen(layout: Layout, room: Room, needsTable: boolean): void {
  const turns = ROUND_THE_CORNER.flatMap((types) => rowsRoundCorner(layout, room, types));
  LINE_UPS.some((choices) => addKitchen(layout, room, choices, turns));
  if (needsTable) {
    addTable(layout, room, ["table-for-four", "table-for-two"]);
  }
}

function addKitchen(layout: Layout, room: Room, choices: FurnitureType[][], turns: Row[]): boolean {
  const rows = choices.flatMap((types) =>
    rowsAlongWalls(layout, room, types).map((row) => {
      const sink = itemAt(row.pieces, types.indexOf("sink"));
      return { ...row, score: scoreRow(layout, row, sink, turnsFrom(row, turns)) };
    }),
  );
  const row = addBestGroup(layout, rows);
  if (!row) {
    return false;
  }
  turnsFrom(row, turns).some(({ pieces }) => addTogether(layout, pieces, room));
  if (!startsWithFridge(row)) {
    addInCorner(layout, room, "fridge");
  }
  return true;
}

function scoreRow(layout: Layout, row: Row, sink: Piece, turns: Row[]): number {
  const { pieces, fromCorner } = row;
  const length = pieces.length + (turns[0]?.pieces.length ?? 0) + (startsWithFridge(row) ? 0.5 : 0);
  return (
    length * 0.3 +
    (layout.isUnderWindow(sink) ? 0.8 : 0) -
    Math.min(fromCorner.first, fromCorner.last, 1) * 1.5 +
    layout.awayFromDoors(sink) * 0.1
  );
}

function startsWithFridge({ pieces }: Row): boolean {
  return itemAt(pieces, 0).type === "fridge";
}

function turnsFrom({ pieces, fromCorner }: Row, turns: Row[]): Row[] {
  const last = itemAt(pieces, -1);
  if (fromCorner.last >= IN_CORNER || last.type !== "counter") {
    return [];
  }
  return turns.filter((turn) => meetInCorner(last, itemAt(turn.pieces, 0)));
}

function meetInCorner(first: Piece, second: Piece): boolean {
  const look = facing(first.angle);
  const otherLook = facing(second.angle);
  const isSquare = Math.abs(look.x * otherLook.x + look.z * otherLook.z) < SQUARE_ENOUGH;
  const otherCorners = cornersOf(footprint(second));
  return (
    isSquare &&
    cornersOf(footprint(first)).some((corner) =>
      otherCorners.some((otherCorner) => distance(corner, otherCorner) < CORNERS_MEET),
    )
  );
}
