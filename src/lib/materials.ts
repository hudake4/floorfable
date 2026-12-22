import type { RoomKind } from "./plan/schema.ts";

export const SURFACE_NAMES = ["oak", "tile", "concrete", "paving", "plaster"] as const;

export type SurfaceName = (typeof SURFACE_NAMES)[number];
export type PicturePart = "color" | "normal";
export type Pieces = { columns: number; rows: number; staggered: boolean };
export type Surface = {
  scan: string;
  meters: number;
  roughness: number;
  reflects: number;
  bumps: number;
  plain: string;
  average: string;
  variety?: Pieces | "blend";
};

export const SURFACES: Record<SurfaceName, Surface> = {
  oak: {
    scan: "laminate_floor_02",
    meters: 1.7,
    roughness: 0.55,
    reflects: 0.45,
    bumps: 0.8,
    plain: "#cda77b",
    average: "#9c8164",
    variety: { columns: 1, rows: 8, staggered: true },
  },
  tile: {
    scan: "granite_tile_04",
    meters: 2,
    roughness: 0.4,
    reflects: 0.65,
    bumps: 0.6,
    plain: "#c3cdcc",
    average: "#726657",
    variety: { columns: 5, rows: 5, staggered: false },
  },
  concrete: {
    scan: "concrete_floor_worn_001",
    meters: 3,
    roughness: 0.75,
    reflects: 0.1,
    bumps: 0.8,
    plain: "#b0b3af",
    average: "#565754",
    variety: "blend",
  },
  paving: {
    scan: "rectangular_paving",
    meters: 2,
    roughness: 0.9,
    reflects: 0,
    bumps: 0.8,
    plain: "#b3a68f",
    average: "#806c56",
    variety: { columns: 10, rows: 5, staggered: false },
  },
  plaster: {
    scan: "white_stucco",
    meters: 2,
    roughness: 0.95,
    reflects: 0,
    bumps: 0.35,
    plain: "#f4f6f1",
    average: "#d7d3d0",
  },
};

const FLOORS: Record<RoomKind, SurfaceName> = {
  living: "oak",
  dining: "oak",
  bedroom: "oak",
  hallway: "oak",
  closet: "oak",
  office: "oak",
  other: "oak",
  kitchen: "tile",
  bathroom: "tile",
  laundry: "tile",
  garage: "concrete",
  outdoor: "paving",
};

export const ROOM_LIGHT_URL = "/materials/room.hdr";

export function floorFor(kind: RoomKind): SurfaceName {
  return FLOORS[kind];
}

export function pictureUrl(name: SurfaceName, part: PicturePart): string {
  return `/materials/${name}-${part}.webp`;
}
