import { useFrame } from "@react-three/fiber";
import { useRef } from "react";
import type { ReactNode } from "react";
import type { Group, Material } from "three";

import type { Room } from "../../lib/plan/model.ts";
import { WALL_HEIGHT } from "../../lib/plan/walls.ts";
import { withKeys } from "../../lib/with-keys.ts";
import type { EntryRef } from "./entry.ts";
import { useRoomShape } from "./use-room-shape.ts";

type CeilingsProps = { rooms: Room[]; material: Material; entry: EntryRef };

export function Ceilings({ rooms, material, entry }: CeilingsProps): ReactNode {
  const all = useRef<Group>(null);
  const indoorRooms = rooms.filter(({ kind }) => kind !== "outdoor");
  useFrame(() => {
    if (all.current) {
      all.current.visible = !entry.current.climbing;
    }
  });
  return (
    <group ref={all}>
      {withKeys(indoorRooms, ({ name }) => name).map(({ key, item: room }) => (
        <Ceiling key={key} room={room} material={material} />
      ))}
    </group>
  );
}

function Ceiling({ room, material }: { room: Room; material: Material }): ReactNode {
  const shape = useRoomShape(room);
  return (
    <mesh rotation-x={Math.PI / 2} position-y={WALL_HEIGHT} material={material}>
      <shapeGeometry args={[shape]} />
    </mesh>
  );
}
