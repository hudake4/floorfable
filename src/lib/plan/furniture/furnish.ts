import type { Plan, Room } from "../model.ts";
import type { RoomKind } from "../schema.ts";
import { furnishBedroom } from "./bedroom.ts";
import type { Piece } from "./catalog.ts";
import { furnishKitchen } from "./kitchen.ts";
import { Layout } from "./layout.ts";
import { furnishLivingRoom } from "./living-room.ts";
import { furnishBathroom, furnishDiningRoom, furnishLaundry, furnishOffice } from "./other-rooms.ts";

type FurnishRoom = (layout: Layout, room: Room) => void;

export function furnish(plan: Plan): Piece[] {
  const layout = new Layout(plan);
  const rules = rulesFor(plan);
  for (const room of plan.rooms) {
    rules.get(room.kind)?.(layout, room);
  }
  return layout.pieces;
}

function rulesFor({ rooms }: Plan): Map<RoomKind, FurnishRoom> {
  const kinds = new Set(rooms.map(({ kind }) => kind));
  const hasDiningRoom = kinds.has("dining");
  const hasKitchen = kinds.has("kitchen");
  return new Map<RoomKind, FurnishRoom>([
    ["bedroom", furnishBedroom],
    ["kitchen", (layout, room) => furnishKitchen(layout, room, !hasDiningRoom)],
    ["living", (layout, room) => furnishLivingRoom(layout, room, !hasDiningRoom && !hasKitchen)],
    ["dining", furnishDiningRoom],
    ["bathroom", furnishBathroom],
    ["laundry", furnishLaundry],
    ["office", furnishOffice],
  ]);
}
