import { invalidate } from "@react-three/fiber";
import { useLayoutEffect, useMemo } from "react";
import type { RefObject } from "react";

import { furnitureBarriers } from "../../lib/plan/furniture/solid.ts";
import { stepAside } from "../../lib/plan/furniture/step-aside.ts";
import type { Spot } from "../../lib/plan/geometry.ts";
import type { Plan } from "../../lib/plan/model.ts";
import { findBarriers } from "../../lib/plan/walk.ts";
import type { Barrier } from "../../lib/plan/walk.ts";
import type { FurnitureState } from "./use-furniture.ts";

export function useSolidFurniture(plan: Plan, { pieces, models }: FurnitureState, at: RefObject<Spot>): Barrier[] {
  const isShown = models !== null;

  useLayoutEffect(() => {
    if (isShown) {
      at.current = stepAside(at.current, plan, pieces);
      invalidate();
    }
  }, [isShown, plan, pieces, at]);

  return useMemo(
    () => (isShown ? [...findBarriers(plan), ...furnitureBarriers(pieces)] : findBarriers(plan)),
    [isShown, plan, pieces],
  );
}
