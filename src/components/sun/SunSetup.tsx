import { useState } from "react";
import type { ReactNode } from "react";

import type { SunSettings } from "../../lib/sun.ts";
import { CitySelect } from "./CitySelect.tsx";
import { findMyLocation } from "./my-location.ts";

type SunSetupProps = { id: string; sun: SunSettings; onChange: (changes: Partial<SunSettings>) => void };

const BEARINGS = ["north", "northeast", "east", "southeast", "south", "southwest", "west", "northwest"];

export function SunSetup({ id, sun, onChange }: SunSetupProps): ReactNode {
  const [problem, setProblem] = useState<string | null>(null);
  const { place, date, facing } = sun;

  function locateMe(): void {
    setProblem(null);
    findMyLocation(
      (found) => onChange({ place: found }),
      () => setProblem("Your browser didn't share a location. Pick the nearest city instead."),
    );
  }

  return (
    <details>
      <summary>Set date, place and direction</summary>
      <label htmlFor={`${id}-date`}>Date</label>
      <input
        id={`${id}-date`}
        type="date"
        value={date}
        min="1950-01-01"
        max="2050-12-31"
        required
        onChange={(event) => {
          if (event.target.validity.valid) {
            onChange({ date: event.target.value });
          }
        }}
      />

      <label htmlFor={`${id}-place`}>Nearest city</label>
      <CitySelect id={`${id}-place`} place={place} onChange={(next) => onChange({ place: next })} />
      <button type="button" className="sun-locate" onClick={locateMe}>
        Use my location
      </button>
      {problem !== null && <p role="alert">{problem}</p>}

      <label htmlFor={`${id}-facing`}>
        Top of the plan faces {BEARINGS[Math.round(facing / 45) % BEARINGS.length]} ({facing}°)
      </label>
      <input
        id={`${id}-facing`}
        type="range"
        min={0}
        max={355}
        step={5}
        value={facing}
        onChange={(event) => onChange({ facing: Number(event.target.value) })}
      />
    </details>
  );
}
