import type { Spot } from "../geometry.ts";

export type Size = { width: number; depth: number; height: number };

export const FURNITURE = {
  sofa: { width: 2, depth: 0.86, height: 0.88 },
  armchair: { width: 0.9, depth: 0.8, height: 0.86 },
  "coffee-table": { width: 1.1, depth: 0.62, height: 0.4 },
  television: { width: 1.5, depth: 0.45, height: 1.19 },
  bookcase: { width: 0.85, depth: 0.38, height: 1.85 },
  "floor-lamp": { width: 0.32, depth: 0.32, height: 1.6 },
  plant: { width: 0.42, depth: 0.42, height: 1.25 },
  "table-for-six": { width: 1.9, depth: 1.5, height: 0.92 },
  "table-for-four": { width: 1.5, depth: 1.4, height: 0.92 },
  "table-for-two": { width: 0.75, depth: 1.25, height: 0.92 },
  sideboard: { width: 1.5, depth: 0.45, height: 0.75 },
  fridge: { width: 0.7, depth: 0.65, height: 1.8 },
  counter: { width: 0.6, depth: 0.62, height: 0.9 },
  drawers: { width: 0.6, depth: 0.62, height: 0.9 },
  sink: { width: 0.6, depth: 0.62, height: 0.98 },
  stove: { width: 0.6, depth: 0.62, height: 0.9 },
  "double-bed": { width: 1.65, depth: 2.05, height: 0.75 },
  "single-bed": { width: 1, depth: 2, height: 0.7 },
  nightstand: { width: 0.45, depth: 0.4, height: 0.9 },
  wardrobe: { width: 1, depth: 0.6, height: 2.05 },
  bathtub: { width: 1.6, depth: 0.75, height: 0.58 },
  shower: { width: 0.9, depth: 0.9, height: 2 },
  toilet: { width: 0.42, depth: 0.68, height: 0.76 },
  washbasin: { width: 0.55, depth: 0.47, height: 0.95 },
  washer: { width: 0.6, depth: 0.62, height: 0.87 },
  dryer: { width: 0.6, depth: 0.62, height: 0.87 },
  desk: { width: 1.3, depth: 1.1, height: 0.96 },
} as const satisfies Record<string, Size>;

export type FurnitureType = keyof typeof FURNITURE;
export type Piece = Size & { type: FurnitureType; at: Spot; angle: number };

export const FURNITURE_TYPES = Object.keys(FURNITURE).filter((name) => isFurnitureType(name));

function isFurnitureType(name: string): name is FurnitureType {
  return Object.hasOwn(FURNITURE, name);
}
