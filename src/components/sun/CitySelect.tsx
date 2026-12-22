import { useMemo } from "react";
import type { ReactNode } from "react";

import { US_CITIES, WORLD_CITIES } from "../../lib/places.ts";
import type { Place } from "../../lib/sun.ts";
import { MY_LOCATION } from "./my-location.ts";

type CitySelectProps = { id: string; place: Place; onChange: (place: Place) => void };

export function CitySelect({ id, place, onChange }: CitySelectProps): ReactNode {
  return (
    <select
      id={id}
      value={place.name}
      onChange={(event) => {
        const next = [...US_CITIES, ...WORLD_CITIES].find(({ name }) => name === event.target.value);
        if (next) {
          onChange(next);
        }
      }}
    >
      {place.name === MY_LOCATION && <option>{MY_LOCATION}</option>}
      <CityGroup label="United States" places={US_CITIES} />
      <CityGroup label="Rest of the world" places={WORLD_CITIES} />
    </select>
  );
}

function CityGroup({ label, places }: { label: string; places: Place[] }): ReactNode {
  const sorted = useMemo(() => places.toSorted((first, second) => first.name.localeCompare(second.name)), [places]);
  return (
    <optgroup label={label}>
      {sorted.map(({ name }) => (
        <option key={name}>{name}</option>
      ))}
    </optgroup>
  );
}
