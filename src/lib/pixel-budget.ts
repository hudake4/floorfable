import { itemAt } from "./item-at.ts";
import { clamp } from "./plan/geometry.ts";

export type View = { width: number; height: number };
type MovingPicture = { pixels: number; softest: number; loadPerPixel: number };

const PLAIN_LOAD = 0.4;
const WORTHWHILE = 0.9;

export const MOVING_PICTURES: MovingPicture[] = [
  { pixels: 1_500_000, softest: 0.8, loadPerPixel: 1 },
  { pixels: 1_500_000, softest: 0.4, loadPerPixel: PLAIN_LOAD },
  { pixels: 1_000_000, softest: 0.4, loadPerPixel: PLAIN_LOAD },
  { pixels: 650_000, softest: 0.4, loadPerPixel: PLAIN_LOAD },
  { pixels: 400_000, softest: 0.4, loadPerPixel: PLAIN_LOAD },
];
export const LAST_STEP = MOVING_PICTURES.length - 1;

export function ratioWhileMoving({ width, height }: View, sharpest: number, step = 0): number {
  const { pixels, softest } = itemAt(MOVING_PICTURES, step);
  const affordable = Math.sqrt(pixels / Math.max(1, width * height));
  return clamp(affordable, Math.min(softest, sharpest), sharpest);
}

export function isWorthSoftening(view: View, sharpest: number): boolean {
  return ratioWhileMoving(view, sharpest) < sharpest * WORTHWHILE;
}

export function loadAt(step: number, view: View, sharpest: number): number {
  const { loadPerPixel } = itemAt(MOVING_PICTURES, step);
  return view.width * view.height * ratioWhileMoving(view, sharpest, step) ** 2 * loadPerPixel;
}
