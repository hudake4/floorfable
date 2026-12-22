import type { ReactNode } from "react";

import type { Units } from "../../lib/plan/units.ts";
import type { ViewMode } from "../stage/view-mode.ts";
import { Switch } from "../Switch.tsx";

type StageBarProps = { mode: ViewMode; units: Units; onChange: (mode: ViewMode) => void };

const HOW_TO_WALK = "Drag to look around. Move with W A S D or the arrow keys. ";

export function StageBar({ mode, units, onChange }: StageBarProps): ReactNode {
  return (
    <div className="stage-bar">
      <Switch
        label="View"
        options={[
          { value: "model", label: "Look from above" },
          { value: "walk", label: "Walk through" },
        ]}
        value={mode}
        onChange={onChange}
      />
      <p className="hint">
        {mode === "model" ? (
          `Drag to turn, scroll to zoom. Each square is ${units === "ft" ? "3 ft" : "1 m"}.`
        ) : (
          <>
            {HOW_TO_WALK}
            <span className="skip">Either skips the flight in. </span>Esc to leave.
          </>
        )}
      </p>
    </div>
  );
}
