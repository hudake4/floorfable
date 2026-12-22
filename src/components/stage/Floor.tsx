import type { ReactNode } from "react";
import type { Material } from "three";

import type { Room } from "../../lib/plan/model.ts";
import { useRoomShape } from "./use-room-shape.ts";

export function Floor({ room, material }: { room: Room; material: Material }): ReactNode {
  const shape = useRoomShape(room);
  return (
    <mesh rotation-x={Math.PI / 2} material={material} receiveShadow>
      <shapeGeometry args={[shape]} />
    </mesh>
  );
}
