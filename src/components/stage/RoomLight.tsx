import { invalidate, useThree } from "@react-three/fiber";
import { useEffect, useState } from "react";
import type { ReactNode } from "react";
import { EquirectangularReflectionMapping } from "three";
import type { Texture } from "three";

import { HasRoomPicture, loadRoomPicture } from "./room-picture.ts";

export function RoomLight({ children }: { children: ReactNode }): ReactNode {
  const scene = useThree((state) => state.scene);
  const [isReady, setIsReady] = useState(false);

  useEffect(() => {
    let room: Texture | null = null;
    let hasLeft = false;

    async function light(): Promise<void> {
      const picture = await loadRoomPicture();
      if (!picture || hasLeft) {
        return;
      }
      room = picture.clone();
      room.mapping = EquirectangularReflectionMapping;
      scene.environment = room;
      setIsReady(true);
      invalidate();
    }

    void light();
    return () => {
      hasLeft = true;
      scene.environment = null;
      room?.dispose();
      setIsReady(false);
    };
  }, [scene]);

  return <HasRoomPicture value={isReady}>{children}</HasRoomPicture>;
}
