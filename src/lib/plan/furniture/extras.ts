import { distance } from "../geometry.ts";
import type { Room } from "../model.ts";
import type { FurnitureType } from "./catalog.ts";
import type { Layout } from "./layout.ts";
import { placesAlongWalls, placesOnOpenFloor } from "./places.ts";
import { addBest } from "./placing.ts";

const SMALLEST_ROOM_FOR_PLANT = 9;
const IN_CORNER = 0.12;
const SPACE_FOR_CHAIRS = [0.75, 0.55];

export function addInCorner(layout: Layout, room: Room, type: FurnitureType): void {
  const places = placesAlongWalls(layout, room, type);
  addBest(
    layout,
    places.map(({ piece, fromCorner }) => ({
      piece,
      score: -fromCorner * 2 + layout.awayFromDoors(piece) * 0.1,
    })),
  );
}

export function addPlant(layout: Layout, room: Room): void {
  if (room.area < SMALLEST_ROOM_FOR_PLANT) {
    return;
  }
  const corners = placesAlongWalls(layout, room, "plant").filter(({ fromCorner }) => fromCorner < IN_CORNER);
  addBest(
    layout,
    corners.map(({ piece }) => ({ piece, score: layout.awayFromDoors(piece) })),
  );
}

export function addTable(layout: Layout, room: Room, typesByPreference: FurnitureType[]): void {
  const choices = typesByPreference.flatMap((type) => SPACE_FOR_CHAIRS.map((space) => ({ type, space })));
  choices.some(({ type, space }) => {
    const pieces = placesOnOpenFloor(layout, room, type, space);
    const middle = { x: average(pieces.map(({ at }) => at.x)), z: average(pieces.map(({ at }) => at.z)) };
    return addBest(
      layout,
      pieces.map((piece) => ({ piece, score: -distance(piece.at, middle) })),
    );
  });
}

function average(numbers: number[]): number {
  return numbers.reduce((sum, value) => sum + value, 0) / numbers.length;
}
