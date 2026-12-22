import { invalidate, useFrame } from "@react-three/fiber";
import { useLayoutEffect, useMemo } from "react";
import type { ReactNode } from "react";

import { useQuality } from "../../quality/use-quality.ts";
import type { EntryRef } from "../entry.ts";
import type { SurfaceMaterials } from "../surface-materials.ts";
import { RoomReflection } from "./room-reflection.ts";

type FloorReflectionsProps = { surfaces: SurfaceMaterials; walking: boolean; entry: EntryRef };

const JUST_BEFORE_EFFECTS = 0.5;

export function FloorReflections({ surfaces, walking, entry }: FloorReflectionsProps): ReactNode {
  const isHigh = useQuality() === "high";
  return isHigh && surfaces.canReflect && <ReflectedRoom surfaces={surfaces} walking={walking} entry={entry} />;
}

function ReflectedRoom({ surfaces, walking, entry }: FloorReflectionsProps): ReactNode {
  const reflection = useMemo(() => new RoomReflection(surfaces.room), [surfaces]);
  useLayoutEffect(() => {
    reflection.show();
    surfaces.reflect(true);
    invalidate();
    return () => {
      surfaces.reflect(false);
      reflection.dispose();
      invalidate();
    };
  }, [surfaces, reflection]);
  useFrame(({ gl, scene, camera }) => {
    reflection.draw(gl, scene, camera, walking ? entry.current.progress : 0);
  }, JUST_BEFORE_EFFECTS);
  return null;
}
