import type { ReactNode } from "react";

import type { Units } from "../../lib/plan/units.ts";
import type { Home } from "./home.ts";
import { PlanSection } from "./PlanSection.tsx";
import { RoomTable } from "./RoomTable.tsx";
import { Warnings } from "./Warnings.tsx";

type PlanDetailsProps = {
  home: Home;
  units: Units;
  busy: boolean;
  onChangeUnits: (units: Units) => void;
  onReadAgain: (picture: Blob) => void;
};

export function PlanDetails({ home, units, busy, onChangeUnits, onReadAgain }: PlanDetailsProps): ReactNode {
  return (
    <>
      <PlanSection home={home} units={units} busy={busy} onChangeUnits={onChangeUnits} onReadAgain={onReadAgain} />
      <RoomTable plan={home.plan} units={units} />
      <Warnings warnings={home.plan.warnings} />
    </>
  );
}
