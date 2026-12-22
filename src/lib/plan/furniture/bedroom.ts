import type { Room } from "../model.ts";
import type { FurnitureType, Piece } from "./catalog.ts";
import { addInCorner, addPlant } from "./extras.ts";
import type { Layout } from "./layout.ts";
import { placesAlongWalls } from "./places.ts";
import { addBest, addTogether } from "./placing.ts";
import { facesOpeningView, nextTo, SIDES, stripBeside } from "./poses.ts";

const SMALLEST_ROOM_FOR_DOUBLE_BED = 8.5;
const SMALLEST_ROOM_FOR_DESK = 13;
const SPACE_TO_GET_IN = 0.5;

export function furnishBedroom(layout: Layout, room: Room): void {
  const bed =
    (room.area > SMALLEST_ROOM_FOR_DOUBLE_BED ? addBed(layout, room, "double-bed", 2) : null) ??
    addBed(layout, room, "single-bed", 0.2);
  if (bed) {
    for (const side of SIDES) {
      addTogether(layout, [nextTo(bed, "nightstand", side)], room);
    }
  }
  addInCorner(layout, room, "wardrobe");
  if (room.area > SMALLEST_ROOM_FOR_DESK) {
    addDesk(layout, room);
  }
  addPlant(layout, room);
}

function addBed(layout: Layout, room: Room, type: FurnitureType, worthOfFreeSide: number): Piece | null {
  const places = placesAlongWalls(layout, room, type).map((place) => ({
    ...place,
    freeSides: SIDES.filter((side) => layout.isFree(stripBeside(place.piece, side, SPACE_TO_GET_IN))).length,
  }));
  return addBest(
    layout,
    places
      .filter(({ freeSides }) => freeSides > 0)
      .map(({ piece, fromMiddle, freeSides }) => ({
        piece,
        score:
          freeSides * worthOfFreeSide -
          fromMiddle * 0.8 +
          layout.awayFromDoors(piece) * 0.3 -
          (layout.isUnderWindow(piece) ? 0.5 : 0) +
          facesOpeningView(piece) * 0.8,
      })),
  );
}

function addDesk(layout: Layout, room: Room): void {
  addBest(
    layout,
    placesAlongWalls(layout, room, "desk").map(({ piece, fromCorner }) => ({
      piece,
      score: (layout.isUnderWindow(piece) ? 1 : 0) - fromCorner * 0.5,
    })),
  );
}
