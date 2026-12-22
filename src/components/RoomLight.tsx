import { invalidate, useThree } from "@react-three/fiber";
import { createContext, useContext, useEffect, useLayoutEffect, useState, type ReactNode } from "react";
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

/** Light from all around, with no shadows. `corners` shades walls by the way they face, so the corners between white walls can be seen. */
export function Ambient({ light, corners }: { light: Daylight["sky"]; corners: number }) {
  const scene = useThree((state) => state.scene);
  const { room, sky } = splitAmbient(light, useContext(HasPicture));
  useLayoutEffect(() => {
    scene.environmentIntensity = room;
  }, [scene, room]);
  return (
    <>
      <hemisphereLight args={[light.color, light.bounce, sky]} />
      <directionalLight position={[1, 1.6, 0.4]} color={light.color} intensity={corners} />
      <directionalLight position={[-0.3, 0.6, -1]} color={light.color} intensity={corners / 2} />
    </>
  );
}
