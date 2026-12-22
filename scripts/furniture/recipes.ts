import type { FurnitureType } from "../../src/lib/plan/furniture/catalog.ts";
import type { Vector } from "./vectors.ts";

export type Part = { model: string; size: Vector; at?: Vector; turn?: number };
export type Recipe = { parts: Part[]; colors?: Record<string, string> };

export const KIT_COLORS: Record<string, string> = {
  wood: "#a97b50",
  woodDark: "#7d5637",
  carpet: "#4f7f8a",
  carpetDarker: "#3c6670",
  carpetWhite: "#f3f1ea",
  metal: "#aeb9ba",
  metalLight: "#d5dcdc",
  metalMedium: "#7d898c",
  metalDark: "#39444a",
  plant: "#5d9560",
  lamp: "#f6e6bd",
  glass: "#4d6169",
  _defaultMat: "#eceae4",
};

export const RECIPES: Record<FurnitureType, Recipe> = {
  sofa: { parts: [{ model: "loungeSofa", size: [2, 0.88, 0.86] }] },
  armchair: { parts: [{ model: "loungeChair", size: [0.9, 0.86, 0.8] }], colors: { carpet: "#c98a5e" } },
  "coffee-table": { parts: [{ model: "tableCoffee", size: [1.1, 0.4, 0.62] }] },
  television: {
    parts: [
      { model: "cabinetTelevisionDoors", size: [1.5, 0.5, 0.45] },
      { model: "televisionModern", size: [1.04, 0.69, 0.2], at: [0, 0.5, -0.05] },
    ],
    colors: { metal: "#37444b" },
  },
  bookcase: {
    parts: [
      { model: "bookcaseOpen", size: [0.85, 1.85, 0.38] },
      { model: "books", size: [0.32, 0.24, 0.2], at: [-0.17, 0.274, 0] },
      { model: "books", size: [0.32, 0.24, 0.2], at: [0.18, 0.778, 0], turn: 180 },
      { model: "books", size: [0.32, 0.24, 0.2], at: [-0.12, 1.283, 0] },
    ],
  },
  "floor-lamp": { parts: [{ model: "lampRoundFloor", size: [0.32, 1.6, 0.32] }] },
  plant: { parts: [{ model: "pottedPlant", size: [0.42, 1.25, 0.42] }] },
  "table-for-six": {
    parts: [
      { model: "table", size: [1.9, 0.75, 0.95] },
      ...[-0.6, 0, 0.6].flatMap((x) => [chair(x, 0.515, 180), chair(x, -0.515, 0)]),
    ],
  },
  "table-for-four": {
    parts: [
      { model: "table", size: [1.5, 0.75, 0.85] },
      ...[-0.36, 0.36].flatMap((x) => [chair(x, 0.465, 180), chair(x, -0.465, 0)]),
    ],
  },
  "table-for-two": {
    parts: [{ model: "tableCoffeeSquare", size: [0.75, 0.75, 0.75] }, chair(0, 0.39, 180), chair(0, -0.39, 0)],
  },
  sideboard: { parts: [{ model: "cabinetTelevisionDoors", size: [1.5, 0.75, 0.45] }] },
  fridge: { parts: [{ model: "kitchenFridge", size: [0.7, 1.8, 0.65] }] },
  counter: kitchenUnit("kitchenCabinet"),
  drawers: kitchenUnit("kitchenCabinetDrawer 1"),
  sink: kitchenUnit("kitchenSink", 0.98),
  stove: kitchenUnit("kitchenStoveElectric"),
  "double-bed": { parts: [{ model: "bedDouble", size: [1.65, 0.75, 2.05] }] },
  "single-bed": { parts: [{ model: "bedSingle", size: [1, 0.7, 2] }], colors: { carpet: "#c98a5e" } },
  nightstand: {
    parts: [
      { model: "cabinetBedDrawerTable", size: [0.45, 0.5, 0.4] },
      { model: "lampRoundTable", size: [0.21, 0.4, 0.21], at: [0, 0.5, 0] },
    ],
  },
  wardrobe: { parts: [{ model: "bookcaseClosedDoors", size: [1, 2.05, 0.6] }] },
  bathtub: { parts: [{ model: "bathtub", size: [1.6, 0.58, 0.75] }] },
  shower: { parts: [{ model: "shower", size: [0.9, 2, 0.9] }], colors: { glass: "#bcd3d6" } },
  toilet: { parts: [{ model: "toilet", size: [0.42, 0.76, 0.68] }] },
  washbasin: { parts: [{ model: "bathroomSink", size: [0.55, 0.95, 0.47] }] },
  washer: { parts: [{ model: "washer", size: [0.6, 0.87, 0.62] }] },
  dryer: { parts: [{ model: "dryer", size: [0.6, 0.87, 0.62] }] },
  desk: {
    parts: [
      { model: "desk", size: [1.3, 0.74, 0.68], at: [0, 0, -0.21] },
      { model: "laptop", size: [0.35, 0.215, 0.31], at: [0, 0.74, -0.2] },
      { model: "chairDesk", size: [0.56, 0.96, 0.54], at: [0, 0, 0.28], turn: 180 },
    ],
  },
};

function chair(x: number, z: number, turn: number): Part {
  return { model: "chairCushion", size: [0.45, 0.92, 0.47], at: [x, 0, z], turn };
}

function kitchenUnit(model: string, height = 0.9): Recipe {
  return { parts: [{ model, size: [0.6, height, 0.62] }] };
}
