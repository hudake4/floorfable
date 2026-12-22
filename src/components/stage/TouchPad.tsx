import { invalidate } from "@react-three/fiber";
import type { ReactNode } from "react";

import type { EntryRef } from "./entry.ts";
import type { HeldActions, WalkAction } from "./walk-actions.ts";

type PadButton = { action: WalkAction; label: string; arrow: string };

const BUTTONS: PadButton[] = [
  { action: "forward", label: "Walk forward", arrow: "↑" },
  { action: "left", label: "Step left", arrow: "←" },
  { action: "back", label: "Walk back", arrow: "↓" },
  { action: "right", label: "Step right", arrow: "→" },
];

export function TouchPad({ held, entry }: { held: HeldActions; entry: EntryRef }): ReactNode {
  return (
    <div className="touch-pad">
      {BUTTONS.map(({ action, label, arrow }) => (
        <button
          key={action}
          type="button"
          aria-label={label}
          className={action}
          onPointerDown={(event) => {
            event.currentTarget.setPointerCapture(event.pointerId);
            entry.current.skip = true;
            held.current.add(action);
            invalidate();
          }}
          onLostPointerCapture={() => {
            held.current.delete(action);
            invalidate();
          }}
          onContextMenu={(event) => event.preventDefault()}
        >
          {arrow}
        </button>
      ))}
    </div>
  );
}
