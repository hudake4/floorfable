import { useId, useMemo } from "react";
import type { ReactNode } from "react";

import { HORIZON, localTime, sunAt, sunTimes } from "../../lib/sun.ts";
import type { SunSettings } from "../../lib/sun.ts";
import { daylightGradient, describeDay, formatClock, LAST_MINUTE, playableSpan } from "./day-format.ts";
import { MY_LOCATION } from "./my-location.ts";
import { SunSetup } from "./SunSetup.tsx";
import { useDayPlayer } from "./use-day-player.ts";
import type { ChangeSun } from "./use-day-player.ts";

const NOON = 720;

export function SunControls({ sun, onChange }: { sun: SunSettings; onChange: ChangeSun }): ReactNode {
  const id = useId();
  const { place, date, minutes } = sun;
  const times = useMemo(() => sunTimes(date, place), [date, place]);
  const { playing, play, stop } = useDayPlayer(minutes, playableSpan(times), onChange);

  const change = (changes: Partial<SunSettings>): void => onChange((now) => ({ ...now, ...changes }));
  const isLightAt = (minute: number): boolean => sunAt({ ...sun, minutes: minute }).altitude > HORIZON;

  return (
    <div className="sun-controls">
      <div className="sun-time">
        <label htmlFor={`${id}-time`}>
          <strong>{formatClock(minutes)}</strong>
        </label>
        <button type="button" onClick={playing ? stop : play}>
          {playing ? "Stop" : "Play the day"}
        </button>
        <button
          type="button"
          onClick={() => {
            stop();
            change(localTime(Date.now(), place.zone));
          }}
        >
          Now
        </button>
      </div>
      <input
        id={`${id}-time`}
        type="range"
        min={0}
        max={LAST_MINUTE}
        step={5}
        value={minutes}
        aria-label="Time of day"
        aria-valuetext={formatClock(minutes)}
        style={{ background: daylightGradient(times, isLightAt(0)) }}
        onChange={(event) => {
          stop();
          change({ minutes: Number(event.target.value) });
        }}
      />
      <p>
        {place.name === MY_LOCATION ? "Your location" : place.name}. {describeDay(times, isLightAt(NOON))}
      </p>
      <SunSetup id={id} sun={sun} onChange={change} />
    </div>
  );
}
