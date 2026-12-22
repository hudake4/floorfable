"use client";

import { chooseQuality, useQuality } from "../lib/use-quality.ts";

/** High has every lighting effect. Low is lighter work for phones and older computers. */
export function QualitySwitch() {
  const quality = useQuality();
  return (
    <div className="quality">
      <span>Quality</span>
      <div className="switch small" role="group" aria-label="Quality">
        <button type="button" aria-pressed={quality === "high"} onClick={() => chooseQuality("high")}>
          High
        </button>
        <button type="button" aria-pressed={quality === "low"} onClick={() => chooseQuality("low")}>
          Low
        </button>
      </div>
    </div>
  );
}
