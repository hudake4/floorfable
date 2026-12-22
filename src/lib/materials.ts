import type { RoomKind } from "./plan/schema.ts";

export type SurfaceName = "oak" | "tile" | "concrete" | "paving" | "plaster";

/** What the app needs to know to cover something in a real material. */
export type Surface = {
  /** The Poly Haven scan it's made from. Sources are listed in public/materials/SOURCES.md. */
  scan: string;
  /** How many metres of real floor or wall the picture covers, so nothing is drawn larger or smaller than life. */
  meters: number;
  /** From 0, a mirror, to 1, chalk. */
  roughness: number;
  /** How deep the bumps look. 1 is as scanned. */
  bumps: number;
  /** Shown until the picture arrives, and for good if it never does. The picture is tinted to match it. */
  plain: string;
  /** The picture's own average colour. `node scripts/make-materials.ts` prints it. */
  average: string;
  /**
   * How to hide that the picture repeats. Boards and tiles are dealt out at random, one by one,
   * and boards also start at a random point in each row. "blend" fades between random parts of the picture.
   */
  variety?: { columns: number; rows: number; staggered: boolean } | "blend";
};

export const SURFACES: Record<SurfaceName, Surface> = {
  oak: {
    scan: "laminate_floor_02",
    meters: 1.7,
    roughness: 0.55,
    bumps: 0.8,
    plain: "#cda77b",
    average: "#9c8164",
    variety: { columns: 1, rows: 8, staggered: true },
  },
  tile: {
    scan: "granite_tile_04",
    meters: 2,
    roughness: 0.4,
    bumps: 0.6,
    plain: "#c3cdcc",
    average: "#726657",
    variety: { columns: 5, rows: 5, staggered: false },
  },
  concrete: { scan: "concrete_floor_worn_001", meters: 3, roughness: 0.75, bumps: 0.8, plain: "#b0b3af", average: "#565754", variety: "blend" },
  paving: {
    scan: "rectangular_paving",
    meters: 2,
    roughness: 0.9,
    bumps: 0.8,
    plain: "#b3a68f",
    average: "#806c56",
    variety: { columns: 10, rows: 5, staggered: false },
  },
  // Walls are coloured by corner, so this only sets the ceilings' plain colour.
  plaster: { scan: "white_stucco", meters: 2, roughness: 0.95, bumps: 0.35, plain: "#f4f6f1", average: "#d7d3d0" },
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

export const floorFor = (kind: RoomKind): SurfaceName => FLOORS[kind];
export const pictureUrl = (name: SurfaceName, part: "color" | "normal") => `/materials/${name}-${part}.webp`;
export const ROOM_LIGHT_URL = "/materials/room.hdr";
