import { OrbitControls } from "@react-three/drei";
import { invalidate, useThree } from "@react-three/fiber";
import { useEffect, useRef } from "react";
import type { ReactNode, RefObject } from "react";
import { PerspectiveCamera } from "three";

import type { Plan } from "../../lib/plan/model.ts";
import { LabelTracker } from "./LabelTracker.tsx";
import type { RiseRef } from "./rise.ts";
import type { Direction } from "./seen-from.ts";

type OverviewProps = {
  plan: Plan;
  size: number;
  labels: RefObject<HTMLDivElement | null>;
  rise: RiseRef;
  seenFrom: Direction;
};

export function Overview({ plan, size, labels, rise, seenFrom }: OverviewProps): ReactNode {
  const { camera, size: view } = useThree();
  const placed = useRef(false);

  useEffect(() => {
    if (placed.current || view.width === 0 || !(camera instanceof PerspectiveCamera)) {
      return;
    }
    placed.current = true;
    const distance = distanceToFit(plan, camera.fov, view.width / view.height);
    camera.position.set(...seenFrom).multiplyScalar(distance);
    camera.lookAt(0, 0, 0);
    invalidate();
  }, [camera, view, plan, seenFrom]);

  return (
    <>
      <OrbitControls makeDefault enableDamping maxPolarAngle={Math.PI / 2.1} minDistance={2} maxDistance={size * 5} />
      <LabelTracker rooms={plan.rooms} labels={labels} rise={rise} />
    </>
  );
}

function distanceToFit(plan: Plan, fov: number, aspect: number): number {
  const halfHeight = Math.tan((fov * Math.PI) / 360);
  const reach = Math.max(plan.depth * 0.7, (plan.width * 0.7) / aspect) + 1;
  return reach / halfHeight;
}
