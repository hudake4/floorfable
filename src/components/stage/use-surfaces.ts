import { invalidate } from "@react-three/fiber";
import { useEffect, useMemo } from "react";

import type { Room } from "../../lib/plan/model.ts";
import { makeSurfaceMaterials } from "./surface-materials.ts";
import type { SurfaceMaterials } from "./surface-materials.ts";

const pictures = new Map<string, Promise<HTMLImageElement>>();

export function useSurfaces(rooms: Room[]): SurfaceMaterials {
  const surfaces = useMemo(() => makeSurfaceMaterials(rooms.map(({ kind }) => kind)), [rooms]);
  useEffect(() => {
    const stop = surfaces.load(loadPictureOnce, invalidate);
    return () => {
      stop();
      surfaces.dispose();
    };
  }, [surfaces]);
  return surfaces;
}

async function loadPictureOnce(url: string): Promise<HTMLImageElement> {
  const known = pictures.get(url);
  if (known) {
    return known;
  }
  const picture = decodePicture(url);
  pictures.set(url, picture);
  try {
    return await picture;
  } catch (error) {
    pictures.delete(url);
    throw error;
  }
}

async function decodePicture(url: string): Promise<HTMLImageElement> {
  const image = new Image();
  image.src = url;
  await image.decode();
  return image;
}
