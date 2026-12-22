import type { Segment, Spot } from "./geometry.ts";
import type { OpeningKind, RoomKind } from "./schema.ts";

export type Opening = { kind: OpeningKind; from: number; to: number };

export type Wall = Segment & {
  length: number;
  thickness: number;
  exterior: boolean;
  extendStart: number;
  extendEnd: number;
  openings: Opening[];
};

export type Room = { name: string; kind: RoomKind; corners: Spot[]; area: number };

export type Scale = { metersPerPixel: number; source: "measured" | "estimated" };

export type Plan = {
  walls: Wall[];
  rooms: Room[];
  width: number;
  depth: number;
  scale: Scale;
  warnings: string[];
  unplaced: number;
};
