import type { ReactNode } from "react";

import type { Plan } from "../../lib/plan/model.ts";
import type { Units } from "../../lib/plan/units.ts";
import { Mat } from "./Mat.tsx";
import { NorthArrow } from "./NorthArrow.tsx";

type GroundProps = { plan: Plan; size: number; units: Units; arrowFacing: number | null };

const METERS_PER_YARD = 0.9144;

export function Ground({ plan, size, units, arrowFacing }: GroundProps): ReactNode {
  return (
    <>
      <Mat size={size} cell={units === "ft" ? METERS_PER_YARD : 1} />
      {arrowFacing !== null && <NorthArrow plan={plan} facing={arrowFacing} />}
    </>
  );
}
