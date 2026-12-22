import { itemAt } from "../../item-at.ts";
import type { Room } from "../model.ts";
import type { FurnitureType, Piece } from "./catalog.ts";
import { addInCorner, addPlant, addTable } from "./extras.ts";
import type { Layout } from "./layout.ts";
import { placesAlongWalls } from "./places.ts";
import { addBest, addBestGroup } from "./placing.ts";
import { rowsAlongWalls } from "./rows.ts";

const SMALLEST_ROOM_FOR_BATHTUB = 4;
const LAUNDRY_ROWS: FurnitureType[][] = [["washer", "dryer", "counter"], ["washer", "dryer"], ["washer"]];

export function furnishDiningRoom(layout: Layout, room: Room): void {
  addTable(layout, room, ["table-for-six", "table-for-four", "table-for-two"]);
  addBest(
    layout,
    placesAlongWalls(layout, room, "sideboard").map(({ piece, fromMiddle }) => ({ piece, score: -fromMiddle })),
  );
  addPlant(layout, room);
}

export function furnishBathroom(layout: Layout, room: Room): void {
  const bathtub = room.area > SMALLEST_ROOM_FOR_BATHTUB ? addPlaceToWash(layout, room, "bathtub") : null;
  if (!bathtub) {
    addPlaceToWash(layout, room, "shower");
  }
  addBest(
    layout,
    placesAlongWalls(layout, room, "toilet").map(({ piece, fromCorner }) => ({
      piece,
      score: layout.awayFromDoors(piece) * 0.3 - fromCorner * 0.3,
    })),
  );
  addBest(
    layout,
    placesAlongWalls(layout, room, "washbasin").map(({ piece, fromMiddle }) => ({
      piece,
      score: -fromMiddle * 0.3 - (layout.isUnderWindow(piece) ? 0.3 : 0),
    })),
  );
}

function addPlaceToWash(layout: Layout, room: Room, type: FurnitureType): Piece | null {
  return addBest(
    layout,
    placesAlongWalls(layout, room, type).map(({ piece, fromCorner }) => ({
      piece,
      score: -fromCorner * 2 + layout.awayFromDoors(piece) * 0.4,
    })),
  );
}

export function furnishLaundry(layout: Layout, room: Room): void {
  LAUNDRY_ROWS.some((types) =>
    addBestGroup(
      layout,
      rowsAlongWalls(layout, room, types).map(({ pieces, fromCorner }) => ({
        pieces,
        score: -Math.min(fromCorner.first, fromCorner.last) + layout.awayFromDoors(itemAt(pieces, 0)) * 0.1,
      })),
    ),
  );
}

export function furnishOffice(layout: Layout, room: Room): void {
  addBest(
    layout,
    placesAlongWalls(layout, room, "desk").map(({ piece, fromMiddle }) => ({
      piece,
      score: (layout.isUnderWindow(piece) ? 1 : 0) - fromMiddle * 0.5 + layout.awayFromDoors(piece) * 0.1,
    })),
  );
  addInCorner(layout, room, "bookcase");
  addPlant(layout, room);
}
