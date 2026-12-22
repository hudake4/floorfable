export const ROOMS = [
  "living",
  "dining",
  "kitchen",
  "bedroom",
  "bathroom",
  "hallway",
  "closet",
  "laundry",
  "office",
  "garage",
  "outdoor",
  "other",
] as const;

export type Room = (typeof ROOMS)[number];
