import { useMemo } from "react";
import { Shape, Vector2 } from "three";

import type { Room } from "../../lib/plan/model.ts";

export function useRoomShape({ corners }: Room): Shape {
  return useMemo(() => new Shape(corners.map(({ x, z }) => new Vector2(x, z))), [corners]);
}
