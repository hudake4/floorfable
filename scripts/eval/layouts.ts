import { itemAt } from "../../src/lib/item-at.ts";
import type { RoomKind } from "../../src/lib/plan/schema.ts";

export type Point = [x: number, y: number];
export type Line = [x1: number, y1: number, x2: number, y2: number];
type LayoutRoom = [name: string, kind: RoomKind, ...outline: Point[]];

export type Layout = {
  outer: Point[];
  inner: Line[];
  doors: Line[];
  windows: Line[];
  passages: Line[];
  rooms: LayoutRoom[];
};

function box(left: number, top: number, right: number, bottom: number): Point[] {
  return [
    [left, top],
    [right, top],
    [right, bottom],
    [left, bottom],
  ];
}

export const HOUSE: Layout = {
  outer: [
    [0, 0],
    [52, 0],
    [52, 24],
    [34, 24],
    [34, 38],
    [0, 38],
  ],
  inner: [
    [0, 14, 52, 14],
    [0, 18, 52, 18],
    [12, 0, 12, 14],
    [20, 0, 20, 14],
    [34, 0, 34, 14],
    [34, 18, 34, 24],
    [44, 18, 44, 24],
    [20, 18, 20, 38],
    [20, 30, 34, 30],
  ],
  doors: [
    [4, 14, 6.7, 14],
    [15, 14, 17.5, 14],
    [25, 14, 27.7, 14],
    [38, 14, 40.7, 14],
    [37, 18, 39.5, 18],
    [46, 18, 48.5, 18],
    [25, 30, 27.7, 30],
    [8, 38, 11, 38],
    [34, 33, 34, 35.7],
  ],
  windows: [
    [3, 0, 9, 0],
    [14.5, 0, 17.5, 0],
    [23, 0, 31, 0],
    [38, 0, 47, 0],
    [0, 4, 0, 10],
    [0, 23, 0, 33],
    [52, 4, 52, 10],
    [52, 19.5, 52, 22.5],
    [13, 38, 18, 38],
    [22, 38, 30, 38],
    [38, 24, 41, 24],
  ],
  passages: [
    [6, 18, 12, 18],
    [24, 18, 30, 18],
    [20, 21, 20, 27],
  ],
  rooms: [
    ["Bedroom 2", "bedroom", ...box(0, 0, 12, 14)],
    ["Bath", "bathroom", ...box(12, 0, 20, 14)],
    ["Bedroom 3", "bedroom", ...box(20, 0, 34, 14)],
    ["Primary bedroom", "bedroom", ...box(34, 0, 52, 14)],
    ["Hall", "hallway", ...box(0, 14, 52, 18)],
    ["Primary bath", "bathroom", ...box(34, 18, 44, 24)],
    ["Closet", "closet", ...box(44, 18, 52, 24)],
    ["Living room", "living", ...box(0, 18, 20, 38)],
    ["Kitchen", "kitchen", ...box(20, 18, 34, 30)],
    ["Laundry", "laundry", ...box(20, 30, 34, 38)],
  ],
};

export const STUDIO: Layout = {
  outer: [
    [0, 0],
    [9, 0],
    [9, 4],
    [6.5, 6.5],
    [0, 6.5],
  ],
  inner: [
    [6, 0, 6, 2.6],
    [6, 2.6, 9, 2.6],
  ],
  doors: [
    [6, 1.2, 6, 2],
    [0, 3, 0, 3.9],
  ],
  windows: [
    [1, 0, 4, 0],
    [1.5, 6.5, 5, 6.5],
    [8.4, 4.6, 7.1, 5.9],
  ],
  passages: [],
  rooms: [
    ["Studio", "living", [0, 0], [6, 0], [6, 2.6], [9, 2.6], [9, 4], [6.5, 6.5], [0, 6.5]],
    ["Bath", "bathroom", ...box(6, 0, 9, 2.6)],
  ],
};

type OfficeRow = { edges: number[]; top: number; bottom: number; corridorWall: number; windowWall: number };

const OFFICE_ROWS: OfficeRow[] = [
  { edges: [0, 3.2, 7, 9.6, 14, 17.5, 22], top: 0, bottom: 5, corridorWall: 5, windowWall: 0 },
  { edges: [0, 4.5, 7.2, 11, 14.8, 18, 22], top: 7, bottom: 12, corridorWall: 7, windowWall: 12 },
];

const officeRooms = OFFICE_ROWS.flatMap(({ edges, ...row }) =>
  edges.slice(1).map((right, index) => ({ ...row, left: itemAt(edges, index), right })),
);

export const OFFICE: Layout = {
  outer: box(0, 0, 22, 12),
  inner: [
    [0, 5, 22, 5],
    [0, 7, 22, 7],
    ...officeRooms.filter(({ left }) => left > 0).map(({ left, top, bottom }): Line => [left, top, left, bottom]),
  ],
  doors: [
    ...officeRooms.map(({ left, corridorWall }): Line => [left + 0.5, corridorWall, left + 1.4, corridorWall]),
    [0, 5.5, 0, 6.5],
  ],
  windows: [
    ...officeRooms.map(({ left, right, windowWall }): Line => [left + 0.8, windowWall, right - 0.8, windowWall]),
    [22, 5.4, 22, 6.6],
  ],
  passages: [],
  rooms: [
    ["Corridor", "hallway", ...box(0, 5, 22, 7)],
    ...officeRooms.map(({ left, top, right, bottom }, index): LayoutRoom => [
      `Office ${index + 1}`,
      "office",
      ...box(left, top, right, bottom),
    ]),
  ],
};
