"use client";

import type { ReactNode } from "react";

import type { SunSettings } from "../../lib/sun.ts";
import { QualitySwitch } from "../quality/QualitySwitch.tsx";
import { SunControls } from "./SunControls.tsx";
import type { ChangeSun } from "./use-day-player.ts";

type SunPanelProps = { on: boolean; sun: SunSettings | null; onToggle: () => void; onChange: ChangeSun };

export function SunPanel({ on, sun, onToggle, onChange }: SunPanelProps): ReactNode {
  return (
    <div className="sun-panel" role="group" aria-label="Lighting">
      <button type="button" role="switch" aria-checked={on} className="sun-toggle" onClick={onToggle}>
        <span>Real sunlight</span>
      </button>
      {on && sun && <SunControls sun={sun} onChange={onChange} />}
      <QualitySwitch />
    </div>
  );
}
