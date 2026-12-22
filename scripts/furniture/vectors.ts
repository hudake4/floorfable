export type Vector = [x: number, y: number, z: number];

export function vectorBounds(points: Vector[]): { low: Vector; high: Vector } {
  const across = points.map(([x]) => x);
  const up = points.map(([, y]) => y);
  const deep = points.map((point) => point[2]);
  return {
    low: [Math.min(...across), Math.min(...up), Math.min(...deep)],
    high: [Math.max(...across), Math.max(...up), Math.max(...deep)],
  };
}

export function roundVector([x, y, z]: Vector): Vector {
  return [round(x), round(y), round(z)];
}

function round(value: number): number {
  return Math.round(value * 1e4) / 1e4;
}
