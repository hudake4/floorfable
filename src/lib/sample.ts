import type { OpeningKind, Pixel, RawPlan, RoomKind } from "./plan/schema.ts";

type Feet = [x: number, y: number];

const METERS_PER_FOOT = 0.3048;
const PIXELS_PER_FOOT = 30;
export const SAMPLE_IMAGE = { src: "/sample-plan.png", width: 1500, height: 1160 };

function toPixel([x, y]: Feet): Pixel {
  return { x: 150 + x * PIXELS_PER_FOOT, y: 160 + y * PIXELS_PER_FOOT };
}

function outerWall(from: Feet, to: Feet): RawPlan["walls"][number] {
  return { start: toPixel(from), end: toPixel(to), thickness: 20, exterior: true };
}

function innerWall(from: Feet, to: Feet): RawPlan["walls"][number] {
  return { start: toPixel(from), end: toPixel(to), thickness: 12, exterior: false };
}

function opening(kind: OpeningKind, from: Feet, to: Feet): RawPlan["openings"][number] {
  return { kind, start: toPixel(from), end: toPixel(to) };
}

function room(name: string, kind: RoomKind, ...corners: Feet[]): RawPlan["rooms"][number] {
  return { name, kind, corners: corners.map((corner) => toPixel(corner)) };
}

function span(feet: number, from: Feet, to: Feet): RawPlan["dimensions"][number] {
  return { meters: feet * METERS_PER_FOOT, start: toPixel(from), end: toPixel(to) };
}

export const samplePlan: RawPlan = {
  problem: null,
  dimensions: [span(40, [0, 0], [40, 0]), span(28, [0, 0], [0, 28])],
  estimated_width_meters: null,
  walls: [
    outerWall([0, 0], [40, 0]),
    outerWall([40, 0], [40, 28]),
    outerWall([40, 28], [0, 28]),
    outerWall([0, 28], [0, 0]),
    innerWall([0, 12], [40, 12]),
    innerWall([14, 0], [14, 12]),
    innerWall([22, 0], [22, 12]),
    innerWall([14, 8], [22, 8]),
    innerWall([22, 12], [22, 28]),
  ],
  openings: [
    opening("door", [3, 28], [6, 28]),
    opening("door", [14, 8.7], [14, 11.3]),
    opening("door", [22, 8.7], [22, 11.3]),
    opening("door", [16.5, 8], [19, 8]),
    opening("passage", [15.5, 12], [20.5, 12]),
    opening("passage", [22, 15], [22, 22]),
    opening("window", [4, 0], [10, 0]),
    opening("window", [0, 3.5], [0, 8.5]),
    opening("window", [16.5, 0], [19.5, 0]),
    opening("window", [27, 0], [35, 0]),
    opening("window", [40, 3], [40, 9]),
    opening("window", [0, 16], [0, 24]),
    opening("window", [10, 28], [18, 28]),
    opening("window", [27, 28], [35, 28]),
    opening("window", [40, 17], [40, 23]),
  ],
  rooms: [
    room("Bedroom 1", "bedroom", [0, 0], [14, 0], [14, 12], [0, 12]),
    room("Bath", "bathroom", [14, 0], [22, 0], [22, 8], [14, 8]),
    room("Hall", "hallway", [14, 8], [22, 8], [22, 12], [14, 12]),
    room("Bedroom 2", "bedroom", [22, 0], [40, 0], [40, 12], [22, 12]),
    room("Living room", "living", [0, 12], [22, 12], [22, 28], [0, 28]),
    room("Kitchen", "kitchen", [22, 12], [40, 12], [40, 28], [22, 28]),
  ],
  notes: [],
};
