import { useFrame } from "@react-three/fiber";
import { useMemo, useRef, type RefObject } from "react";
import * as THREE from "three";
import { WALL_HEIGHT, type Room } from "../lib/plan/build.ts";
import type { Entry } from "./useFlight.ts";

/** Their material is one-sided, so from above you look straight through them into the rooms. */
export function Ceilings({ rooms, material, entry }: { rooms: Room[]; material: THREE.Material; entry: RefObject<Entry> }) {
  const all = useRef<THREE.Group>(null);
  useFrame(() => {
    all.current!.visible = !entry.current.climbing;
  });
  return (
    <group ref={all}>
      {rooms.map((room, i) => room.kind !== "outdoor" && <Ceiling key={i} room={room} material={material} />)}
    </group>
  );
}

function Ceiling({ room, material }: { room: Room; material: THREE.Material }) {
  const shape = useMemo(() => new THREE.Shape(room.corners.map((c) => new THREE.Vector2(c.x, c.z))), [room]);
  return (
    <mesh rotation-x={Math.PI / 2} position-y={WALL_HEIGHT} material={material}>
      <shapeGeometry args={[shape]} />
    </mesh>
  );
}
