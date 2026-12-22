import { invalidate } from "@react-three/fiber";
import { useEffect, useMemo } from "react";
import type { Room } from "../lib/plan/build.ts";
import { makeSurfaceMaterials, type SurfaceMaterials } from "../lib/surface-materials.ts";

/** Kept between homes, so changing floors shows real materials at once. */
const pictures = new Map<string, Promise<HTMLImageElement>>();

function loadPicture(url: string): Promise<HTMLImageElement> {
  let picture = pictures.get(url);
  if (!picture) {
    const image = new Image();
    image.src = url;
    // Unpacked here, off the main thread, so that its first frame isn't held up.
    picture = image.decode().then(() => image);
    // Forget a failure, so the next home tries again.
    picture.catch(() => pictures.delete(url));
    pictures.set(url, picture);
  }
  return picture;
}

/** Materials for the floors, walls and ceilings of a home. They start as plain colours and turn real as pictures arrive. */
export function useSurfaces(rooms: Room[]): SurfaceMaterials {
  const surfaces = useMemo(() => makeSurfaceMaterials(rooms.map((room) => room.kind)), [rooms]);
  useEffect(() => {
    const stop = surfaces.load(loadPicture, invalidate);
    return () => {
      stop();
      surfaces.dispose();
    };
  }, [surfaces]);
  return surfaces;
}
