import { useMemo, useState } from "react";
import type { Dispatch, SetStateAction } from "react";

import type { ViewMode } from "../stage/view-mode.ts";
import { createSampleHome } from "./home.ts";
import type { Building, Home } from "./home.ts";
import { useObjectUrls } from "./use-object-urls.ts";

type ShownHome = {
  home: Home;
  building: Building | null;
  mode: ViewMode;
  changeMode: (mode: ViewMode) => void;
  show: (home: Home) => void;
  setBuilding: Dispatch<SetStateAction<Building | null>>;
  changeHome: (src: string, change: Partial<Home>) => void;
  createUrl: (picture: Blob) => string;
};

export function useShownHome(): ShownHome {
  const [home, setHome] = useState(createSampleHome);
  const [building, setBuilding] = useState<Building | null>(null);
  const [mode, setMode] = useState<ViewMode>("model");
  const createUrl = useObjectUrls(useMemo(() => findUrlsInUse(home, building), [home, building]));

  function show(next: Home): void {
    setHome(next);
    setMode("model");
  }

  function changeHome(src: string, change: Partial<Home>): void {
    setHome((now) => (now.src === src ? { ...now, ...change } : now));
    setBuilding((now) => now && changeHomeIn(now, src, change));
  }

  return { home, building, mode, changeMode: setMode, show, setBuilding, changeHome, createUrl };
}

function findUrlsInUse(home: Home, building: Building | null): string[] {
  const floors = building?.floors ?? [];
  return [
    home.src,
    ...floors.map(({ src }) => src),
    ...floors.flatMap((floor) => (floor.home ? [floor.home.src] : [])),
  ];
}

function changeHomeIn(building: Building, src: string, change: Partial<Home>): Building {
  const floors = building.floors.map((floor) =>
    floor.home?.src === src ? { ...floor, home: { ...floor.home, ...change } } : floor,
  );
  return { ...building, floors };
}
