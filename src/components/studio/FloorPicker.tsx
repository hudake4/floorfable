import type { ReactNode } from "react";

import type { Building, FloorChoice, Home } from "./home.ts";
import type { Progress } from "./use-latest-job.ts";

type FloorPickerProps = {
  building: Building;
  shownHome: Home;
  progress: Progress | null;
  onPick: (choice: FloorChoice) => void;
};

export function FloorPicker({ building, shownHome, progress, onPick }: FloorPickerProps): ReactNode {
  return (
    <section>
      <h2>Floors in {building.title}</h2>
      <p className="floors-help">Pick a floor to build it in 3D. Each new one costs about 3 cents to read.</p>
      <ul className="floors">
        {building.floors.map((floor) => (
          <li key={floor.src}>
            <button
              type="button"
              aria-pressed={floor.home?.src === shownHome.src}
              disabled={progress !== null}
              onClick={() => onPick(floor)}
            >
              <img src={floor.src} alt="" />
              <strong>{floor.name}</strong>
              <span>{describeStatus(floor, shownHome, progress)}</span>
            </button>
          </li>
        ))}
      </ul>
      {building.note !== null && <p className="floors-help">{building.note}</p>}
    </section>
  );
}

function describeStatus(floor: FloorChoice, shownHome: Home, progress: Progress | null): string {
  if (progress?.picture === floor.picture) {
    return "Reading";
  }
  if (floor.home?.src === shownHome.src) {
    return "On show";
  }
  return floor.home ? "Ready" : "Not read";
}
