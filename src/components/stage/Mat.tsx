import type { ReactNode } from "react";

import { MAT_CLOTH, MAT_LINE } from "./stage-colors.ts";

export function Mat({ size, cell }: { size: number; cell: number }): ReactNode {
  const cells = Math.ceil((size * 5) / cell / 2) * 2;
  return (
    <group position-y={-0.03}>
      <mesh rotation-x={-Math.PI / 2} receiveShadow>
        <planeGeometry args={[size * 40, size * 40]} />
        <meshStandardMaterial color={MAT_CLOTH} roughness={1} />
      </mesh>
      <gridHelper
        key={cells}
        args={[cells * cell, cells, MAT_LINE, MAT_LINE]}
        position-y={0.005}
        renderOrder={-1}
        material-transparent
        material-opacity={0.5}
        material-depthWrite={false}
      />
    </group>
  );
}
