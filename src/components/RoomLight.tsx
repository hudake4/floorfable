import { invalidate, useFrame, useThree } from "@react-three/fiber";
import { createContext, useContext, useEffect, useRef, useState, type ReactNode } from "react";
import * as THREE from "three";
import { HDRLoader } from "three/addons/loaders/HDRLoader.js";
import { ROOM_LIGHT_URL } from "../lib/materials.ts";
import { splitAmbient } from "../lib/room-light.ts";
import type { Daylight } from "../lib/sun.ts";

const HasPicture = createContext(false);

/** Kept between homes, so changing floors doesn't fetch it again. */
let picture: Promise<THREE.DataTexture> | null = null;

function loadPicture() {
  picture ??= new HDRLoader().loadAsync(ROOM_LIGHT_URL);
  // Forget a failure, so the next home tries again.
  picture.catch(() => (picture = null));
  return picture;
}

/** Lights the home with a picture of a real room once it arrives. Without it, the light is even, and nothing else changes. */
export function RoomLight({ children }: { children: ReactNode }) {
  const scene = useThree((state) => state.scene);
  const [ready, setReady] = useState(false);

  useEffect(() => {
    let room: THREE.Texture | null = null;
    let left = false;
    loadPicture().then(
      (loaded) => {
        if (left) return;
        room = loaded.clone();
        room.mapping = THREE.EquirectangularReflectionMapping;
        scene.environment = room;
        setReady(true);
        invalidate();
      },
      () => {},
    );
    return () => {
      left = true;
      scene.environment = null;
      room?.dispose();
      setReady(false);
    };
  }, [scene]);

  return <HasPicture value={ready}>{children}</HasPicture>;
}

type AmbientProps = {
  light: Daylight["sky"];
  corners: number;
  /** Starts from this light, and reaches the other one as `progress` goes from 0 to 1. */
  from?: Daylight["sky"];
  progress?: () => number;
};

/** Light from all around, with no shadows. `corners` shades walls by the way they face, so the corners between white walls can be seen. */
export function Ambient({ light, corners, from = light, progress = () => 1 }: AmbientProps) {
  const scene = useThree((state) => state.scene);
  const hasPicture = useContext(HasPicture);
  const [first, last] = [splitAmbient(from, hasPicture), splitAmbient(light, hasPicture)];
  const even = useRef<THREE.HemisphereLight>(null);
  useFrame(() => {
    const t = progress();
    scene.environmentIntensity = THREE.MathUtils.lerp(first.room, last.room, t);
    even.current!.intensity = THREE.MathUtils.lerp(first.sky, last.sky, t);
    even.current!.color.set(from.color).lerp(goal.set(light.color), t);
    even.current!.groundColor.set(from.bounce).lerp(goal.set(light.bounce), t);
  });
  return (
    <>
      <hemisphereLight ref={even} />
      <directionalLight position={[1, 1.6, 0.4]} color={light.color} intensity={corners} />
      <directionalLight position={[-0.3, 0.6, -1]} color={light.color} intensity={corners / 2} />
    </>
  );
}

const goal = new THREE.Color();
