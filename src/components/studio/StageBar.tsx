import type { ReactNode } from "react";

import type { Units } from "../../lib/plan/units.ts";
import type { ViewMode } from "../stage/view-mode.ts";
import { Switch } from "../Switch.tsx";
import { FurnitureSwitch } from "./FurnitureSwitch.tsx";

type StageBarProps = {
  mode: ViewMode;
  units: Units;
  furnished: boolean;
  onChange: (mode: ViewMode) => void;
  onFurnish: (furnished: boolean) => void;
};

export function StageBar({ mode, units, furnished, onChange, onFurnish }: StageBarProps): ReactNode {
  return (
    <>
      <FurnitureSwitch on={furnished} onChange={onFurnish} />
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
              <span className="with-keys">
                Click to look with the mouse, or drag. Move with W A S D or the arrow keys, and hold Shift to run.{" "}
              </span>
              <span className="with-touch">Drag to look around. Walk with the arrows. </span>
              <span className="skip">Either skips the flight in. </span>
              <span className="with-keys">Esc frees the mouse, then leaves.</span>
            </>
          )}
        </p>
      </div>
    </>
  );
}
