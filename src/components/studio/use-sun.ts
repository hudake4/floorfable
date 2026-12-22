import { useCallback, useState } from "react";

import { guessPlace } from "../../lib/places.ts";
import { defaultSun } from "../../lib/sun.ts";
import type { SunSettings } from "../../lib/sun.ts";
import type { ChangeSun } from "../sun/use-day-player.ts";

type SunState = { isOn: boolean; sun: SunSettings | null; toggle: () => void; change: ChangeSun };

export function useSun(): SunState {
  const [isOn, setIsOn] = useState(false);
  const [sun, setSun] = useState<SunSettings | null>(null);

  const change = useCallback<ChangeSun>((applyChange) => setSun((now) => now && applyChange(now)), []);

  function toggle(): void {
    setSun((now) => now ?? defaultSun(guessPlace(new Intl.DateTimeFormat().resolvedOptions().timeZone)));
    setIsOn((now) => !now);
  }

  return { isOn, sun, toggle, change };
}
