import { useMemo } from "react";
import type { ReactNode } from "react";
import { DoubleSide } from "three";

import type { Plan } from "../../lib/plan/model.ts";
import { findRoof } from "../../lib/plan/roof.ts";
import { WALL_HEIGHT } from "../../lib/plan/walls.ts";

const OVERLAP_WITH_WALLS = 0.05;

export function Roof({ plan }: { plan: Plan }): ReactNode {
  const slabs = useMemo(() => findRoof(plan), [plan]);
  return slabs.map((slab) => (
    <mesh
      key={`${slab.x},${slab.z}`}
      position={[slab.x + slab.width / 2, WALL_HEIGHT - OVERLAP_WITH_WALLS, slab.z + slab.depth / 2]}
      castShadow
    >
      <boxGeometry args={[slab.width, 0.3, slab.depth]} />
      <meshBasicMaterial colorWrite={false} depthWrite={false} shadowSide={DoubleSide} />
    </mesh>
  ));
}
