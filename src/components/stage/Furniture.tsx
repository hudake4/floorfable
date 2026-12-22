import { invalidate, useFrame, useThree } from "@react-three/fiber";
import { memo, useEffect, useLayoutEffect, useMemo, useRef } from "react";
import type { ReactNode } from "react";
import { DirectionalLight } from "three";
import type { Mesh, Scene } from "three";

import type { Piece } from "../../lib/plan/furniture/catalog.ts";
import { drawnHeight, lowestRise } from "../../lib/plan/rise.ts";
import { furnitureShape } from "./furniture-models.ts";
import type { FurnitureModels } from "./furniture-models.ts";
import type { RiseRef } from "./rise.ts";

type FurnitureProps = { pieces: Piece[]; models: FurnitureModels; rise: RiseRef };

export const Furniture = memo<FurnitureProps>(FurnitureView);

function FurnitureView({ pieces, models, rise }: FurnitureProps): ReactNode {
  const scene = useThree((state) => state.scene);
  const shape = useMemo(() => furnitureShape(pieces, models), [pieces, models]);
  const mesh = useRef<Mesh>(null);

  useEffect(() => () => shape.dispose(), [shape]);

  useLayoutEffect(() => {
    redrawShadows(scene);
    return () => redrawShadows(scene);
  });

  useFrame(() => {
    const share = lowestRise(rise.current.seconds);
    if (mesh.current) {
      mesh.current.visible = share > 0;
      mesh.current.scale.setY(drawnHeight(share));
    }
  });

  return (
    <mesh ref={mesh} geometry={shape} castShadow receiveShadow>
      <meshStandardMaterial vertexColors roughness={0.9} />
    </mesh>
  );
}

function redrawShadows(scene: Scene): void {
  scene.traverse((object) => {
    if (object instanceof DirectionalLight && object.castShadow) {
      object.shadow.needsUpdate = true;
    }
  });
  invalidate();
}
