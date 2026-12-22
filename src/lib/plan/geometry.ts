export type Spot = { x: number; z: number };
export type Segment = { start: Spot; end: Spot };
export type Bounds = { left: number; right: number; top: number; bottom: number };

export function distance(from: Spot, to: Spot): number {
  return Math.hypot(from.x - to.x, from.z - to.z);
}

export function clamp(value: number, low: number, high: number): number {
  return Math.min(Math.max(value, low), high);
}

export function middleOf({ start, end }: Segment): Spot {
  return { x: (start.x + end.x) / 2, z: (start.z + end.z) / 2 };
}

export function spotBetween(from: Spot, to: Spot, share: number): Spot {
  return { x: from.x + (to.x - from.x) * share, z: from.z + (to.z - from.z) * share };
}

export function boundsOf(spots: Spot[]): Bounds {
  const across = spots.map(({ x }) => x);
  const down = spots.map(({ z }) => z);
  return {
    left: Math.min(...across),
    right: Math.max(...across),
    top: Math.min(...down),
    bottom: Math.max(...down),
  };
}

export function isInside(spot: Spot, corners: Spot[]): boolean {
  const crossed = edgesOf(corners).filter(({ start, end }) => {
    const straddles = end.z > spot.z !== start.z > spot.z;
    return straddles && spot.x < ((start.x - end.x) * (spot.z - end.z)) / (start.z - end.z) + end.x;
  });
  return crossed.length % 2 === 1;
}

export function polygonArea(corners: Spot[]): number {
  return Math.abs(edgesOf(corners).reduce((sum, edge) => sum + crossProduct(edge), 0)) / 2;
}

export function centroidOf(corners: Spot[]): Spot {
  let area = 0;
  let x = 0;
  let z = 0;
  for (const edge of edgesOf(corners)) {
    const cross = crossProduct(edge);
    area += cross;
    x += (edge.start.x + edge.end.x) * cross;
    z += (edge.start.z + edge.end.z) * cross;
  }
  return { x: x / (3 * area), z: z / (3 * area) };
}

function edgesOf(corners: Spot[]): Segment[] {
  return corners.map((start, index) => ({ start, end: corners[(index + 1) % corners.length] ?? start }));
}

function crossProduct({ start, end }: Segment): number {
  return start.x * end.z - end.x * start.z;
}
