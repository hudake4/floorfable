import { useFrame } from "@react-three/fiber";
import { useMemo } from "react";
import type { ReactNode, RefObject } from "react";
import { Vector3 } from "three";

import { centroidOf } from "../../lib/plan/geometry.ts";
import type { Room } from "../../lib/plan/model.ts";
import { lowestRise } from "../../lib/plan/rise.ts";
import { WALL_HEIGHT } from "../../lib/plan/walls.ts";
import type { RiseRef } from "./rise.ts";

type LabelTrackerProps = { rooms: Room[]; labels: RefObject<HTMLDivElement | null>; rise: RiseRef };

export function LabelTracker({ rooms, labels, rise }: LabelTrackerProps): ReactNode {
  const spots = useMemo(() => rooms.map(({ corners }) => centroidOf(corners)), [rooms]);
  const point = useMemo(() => new Vector3(), []);
  useFrame(({ camera, size }) => {
    camera.updateMatrixWorld();
    labels.current?.classList.toggle("rising", lowestRise(rise.current.seconds) < 1);
    for (const [index, spot] of spots.entries()) {
      const label = labels.current?.children[index];
      if (!(label instanceof HTMLElement)) {
        continue;
      }
      point.set(spot.x, WALL_HEIGHT * 0.6, spot.z).project(camera);
      const x = ((point.x + 1) / 2) * size.width;
      const y = ((1 - point.y) / 2) * size.height;
      label.style.visibility = point.z < 1 ? "visible" : "hidden";
      label.style.transform = `translate(${x}px, ${y}px) translate(-50%, -50%)`;
    }
  });
  return null;
}
