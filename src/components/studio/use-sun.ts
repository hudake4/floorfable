import { useCallback, useState } from "react";

import { guessPlace } from "../../lib/places.ts";
import { defaultSun } from "../../lib/sun.ts";
import type { ChangeSun } from "../sun/use-day-player.ts";
import { changeSun, restoreSun } from "./sun-state.ts";
import type { SavedSun, SunState } from "./sun-state.ts";

type SunControl = SunState & { toggle: () => void; change: ChangeSun; restore: (saved: SavedSun) => void };

export function useSun(): SunControl {
  const [state, setState] = useState<SunState>({ isOn: false, sun: null, timesRestored: 0 });
  const { timesRestored } = state;

  const change = useCallback<ChangeSun>(
    (apply) => setState((now) => changeSun(now, { timesRestored, apply })),
    [timesRestored],
  );

  function toggle(): void {
    setState((now) => ({
      ...now,
      isOn: !now.isOn,
      sun: now.sun ?? defaultSun(guessPlace(new Intl.DateTimeFormat().resolvedOptions().timeZone)),
    }));
  }

  function restore(saved: SavedSun): void {
    setState((now) => restoreSun(now, saved));
  }

  return { ...state, toggle, change, restore };
}
