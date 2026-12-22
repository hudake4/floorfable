const SPACING = 0.1;
const SHORTEST = 0.001;

export function evenSteps(from: number, to: number): number[] {
  if (to < from) {
    return [];
  }
  if (to - from < SHORTEST) {
    return [from];
  }
  const count = Math.max(1, Math.ceil((to - from) / SPACING / 2)) * 2;
  return Array.from({ length: count + 1 }, (_, index) => from + ((to - from) * index) / count);
}
