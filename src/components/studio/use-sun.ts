import { useCallback, useState } from "react";

import type { FableSettings } from "../../lib/fable.ts";
import { guessPlace } from "../../lib/places.ts";
import { defaultSun } from "../../lib/sun.ts";
import type { SunSettings } from "../../lib/sun.ts";
import type { ChangeSun } from "../sun/use-day-player.ts";

type SunState = {
  isOn: boolean;
  sun: SunSettings | null;
  toggle: () => void;
  change: ChangeSun;
  restore: (saved: SavedSun) => void;
};
type SavedSun = FableSettings["sun"];

export function useSun(): SunState {
  const [isOn, setIsOn] = useState(false);
  const [sun, setSun] = useState<SunSettings | null>(null);

  const change = useCallback<ChangeSun>((applyChange) => setSun((now) => now && applyChange(now)), []);

  function toggle(): void {
    setSun((now) => now ?? defaultSun(guessPlace(new Intl.DateTimeFormat().resolvedOptions().timeZone)));
    setIsOn((now) => !now);
  }

  function restore({ on, settings }: SavedSun): void {
    setSun(settings);
    setIsOn(on && settings !== null);
  }

  return { isOn, sun, toggle, change, restore };
}
