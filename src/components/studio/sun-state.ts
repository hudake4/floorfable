import type { FableSettings } from "../../lib/fable.ts";
import type { SunSettings } from "../../lib/sun.ts";

export type SavedSun = FableSettings["sun"];
export type SunState = { isOn: boolean; sun: SunSettings | null; timesRestored: number };
type SunChange = { timesRestored: number; apply: (sun: SunSettings) => SunSettings };

export function changeSun(state: SunState, { timesRestored, apply }: SunChange): SunState {
  const isOutdated = timesRestored !== state.timesRestored;
  return isOutdated || !state.sun ? state : { ...state, sun: apply(state.sun) };
}

export function restoreSun(state: SunState, { on, settings }: SavedSun): SunState {
  return { isOn: on && settings !== null, sun: settings, timesRestored: state.timesRestored + 1 };
}
