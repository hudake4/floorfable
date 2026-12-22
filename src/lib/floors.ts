import { z } from "zod";

const boxSchema = z.object({ left: z.number(), top: z.number(), right: z.number(), bottom: z.number() });
const floorSchema = z.object({ name: z.string(), page: z.int(), box: boxSchema });

export const floorsSchema = z.array(floorSchema);

export type Box = z.infer<typeof boxSchema>;
export type Floor = z.infer<typeof floorSchema>;

export const MAX_PAGES = 12;
const MARGIN = 0.015;

export function addMargins(floors: Floor[]): Floor[] {
  return floors.map((floor) => {
    const neighbours = floors.filter(({ page, box }) => page === floor.page && box !== floor.box).map(({ box }) => box);
    return { ...floor, box: widen(floor.box, neighbours) };
  });
}

function widen(box: Box, neighbours: Box[]): Box {
  const beside = neighbours.filter(({ top, bottom }) => top < box.bottom && bottom > box.top);
  const inColumn = neighbours.filter(({ left, right }) => left < box.right && right > box.left);
  const rightLimits = beside.filter(({ left }) => left >= box.right).map(({ left }) => (box.right + left) / 2);
  const leftLimits = beside.filter(({ right }) => right <= box.left).map(({ right }) => (box.left + right) / 2);
  const bottomLimits = inColumn.filter(({ top }) => top >= box.bottom).map(({ top }) => (box.bottom + top) / 2);
  const topLimits = inColumn.filter(({ bottom }) => bottom <= box.top).map(({ bottom }) => (box.top + bottom) / 2);
  return {
    left: Math.max(0, box.left - MARGIN, ...leftLimits),
    top: Math.max(0, box.top - MARGIN, ...topLimits),
    right: Math.min(1, box.right + MARGIN, ...rightLimits),
    bottom: Math.min(1, box.bottom + MARGIN, ...bottomLimits),
  };
}
