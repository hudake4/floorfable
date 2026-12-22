import type { ReactNode } from "react";
import { CustomBlending, ZeroFactor } from "three";
import type { Material } from "three";

import type { Wall } from "../../lib/plan/model.ts";
import { GLASS_THICKNESS, wallPieces } from "../../lib/plan/walls.ts";
import type { WallPiece } from "../../lib/plan/walls.ts";
import { withKeys } from "../../lib/with-keys.ts";
import type { RiseRef } from "./rise.ts";
import { useRisingWalls } from "./use-rising-walls.ts";
import { placePiece } from "./wall-geometry.ts";

export function Walls({ walls, material, rise }: { walls: Wall[]; material: Material; rise: RiseRef }): ReactNode {
  const { solid, shadow, panesByWall } = useRisingWalls(walls, rise);
  return (
    <>
      <mesh geometry={solid} material={material} customDepthMaterial={shadow} castShadow receiveShadow />
      <group ref={panesByWall}>
        {withKeys(walls, ({ start, end }) => `${start.x},${start.z},${end.x},${end.z}`).map(({ key, item: wall }) => (
          <group key={key}>
            <Panes wall={wall} />
          </group>
        ))}
      </group>
    </>
  );
}

function Panes({ wall }: { wall: Wall }): ReactNode {
  return wallPieces(wall)
    .filter(({ material }) => material === "glass")
    .map((pane) => <Pane key={pane.from} wall={wall} pane={pane} />);
}

function Pane({ wall, pane }: { wall: Wall; pane: WallPiece }): ReactNode {
  const { position, angle } = placePiece(wall, pane);
  return (
    <mesh position={position} rotation-y={angle}>
      <boxGeometry args={[pane.to - pane.from, pane.top - pane.bottom, GLASS_THICKNESS]} />
      <meshStandardMaterial
        color="#a9d3e0"
        transparent
        opacity={0.25}
        roughness={0.1}
        depthWrite={false}
        blending={CustomBlending}
        blendSrcAlpha={ZeroFactor}
        blendDstAlpha={ZeroFactor}
      />
    </mesh>
  );
}
