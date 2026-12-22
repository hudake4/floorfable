export type Glide = { speed: number; moved: number };

const QUICKNESS = 12;
const STANDSTILL = 0.02;

export function glide(speed: number, wanted: number, seconds: number): Glide {
  const kept = Math.exp(-QUICKNESS * seconds);
  const next = wanted + (speed - wanted) * kept;
  const moved = wanted * seconds + ((speed - wanted) * (1 - kept)) / QUICKNESS;
  return { speed: wanted === 0 && Math.abs(next) < STANDSTILL ? 0 : next, moved };
}
