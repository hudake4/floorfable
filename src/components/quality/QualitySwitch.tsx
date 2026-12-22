"use client";

import type { ReactNode } from "react";

import { Switch } from "../Switch.tsx";
import { chooseQuality, useQuality } from "./use-quality.ts";

export function QualitySwitch(): ReactNode {
  const quality = useQuality();
  return (
    <div className="quality">
      <span>Quality</span>
      <Switch
        label="Quality"
        options={[
          { value: "high", label: "High" },
          { value: "low", label: "Low" },
        ]}
        value={quality}
        isSmall
        onChange={chooseQuality}
      />
    </div>
  );
}
