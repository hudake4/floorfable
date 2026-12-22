import { useMemo, useState } from "react";

import { buildPlan } from "../../lib/plan/build.ts";
import type { ViewMode } from "../stage/view-mode.ts";
import { requestReading } from "./api.ts";
import { createSampleHome } from "./home.ts";
import type { Building, FloorChoice, Home } from "./home.ts";
import { openFile } from "./open-file.ts";
import { useLatestJob } from "./use-latest-job.ts";
import type { Progress } from "./use-latest-job.ts";
import { useObjectUrls } from "./use-object-urls.ts";

type Reading = { picture: Blob; title: string; again: boolean; signal: AbortSignal };

export type Homes = {
  home: Home;
  building: Building | null;
  mode: ViewMode;
  progress: Progress | null;
  problem: string | null;
  changeMode: (mode: ViewMode) => void;
  upload: (file: File) => void;
  pick: (choice: FloorChoice) => void;
  readAgain: (picture: Blob) => void;
  cancel: () => void;
};

export function useHomes(): Homes {
  const [home, setHome] = useState(createSampleHome);
  const [building, setBuilding] = useState<Building | null>(null);
  const [mode, setMode] = useState<ViewMode>("model");
  const { progress, problem, report, clearProblem, run, cancel } = useLatestJob();
  const createUrl = useObjectUrls(useMemo(() => findUrlsInUse(home, building), [home, building]));

  async function read({ picture, title, again, signal }: Reading): Promise<Home> {
    report({ task: `Reading ${title}`, patience: "A detailed plan can take a few minutes.", picture });
    const reading = await requestHome(picture, again, signal);
    return { ...reading, title, src: createUrl(picture) };
  }

  function show(next: Home): void {
    setHome(next);
    setMode("model");
  }

  async function open(file: File, signal: AbortSignal): Promise<void> {
    const task = `Looking for floors in ${file.name}`;
    report({ task, patience: "This usually takes under 15 seconds.", picture: null });
    const { title, note, floors } = await openFile(file, signal);
    const [onlyFloor, ...otherFloors] = floors;
    if (onlyFloor && otherFloors.length === 0) {
      show(await read({ picture: onlyFloor.picture, title, again: false, signal }));
      setBuilding(null);
    } else {
      const choices = floors.map((floor) => ({ ...floor, src: createUrl(floor.picture), home: null }));
      setBuilding({ title, note, floors: choices });
    }
  }

  function readAndRemember(picture: Blob, title: string, again: boolean): void {
    void run(async (signal) => {
      const next = await read({ picture, title, again, signal });
      setBuilding((now) => now && rememberHome(now, next));
      show(next);
    });
  }

  function pick({ home: savedHome, picture, name }: FloorChoice): void {
    if (savedHome) {
      clearProblem();
      show(savedHome);
    } else {
      readAndRemember(picture, name, false);
    }
  }

  return {
    home,
    building,
    mode,
    progress,
    problem,
    changeMode: setMode,
    upload: (file) => {
      void run(async (signal) => open(file, signal));
    },
    pick,
    readAgain: (picture) => readAndRemember(picture, home.title, true),
    cancel,
  };
}

function findUrlsInUse(home: Home, building: Building | null): string[] {
  const floors = building?.floors ?? [];
  return [
    home.src,
    ...floors.map(({ src }) => src),
    ...floors.flatMap((floor) => (floor.home ? [floor.home.src] : [])),
  ];
}

function rememberHome(building: Building, home: Home): Building {
  const floors = building.floors.map((floor) => (floor.picture === home.uploadedPicture ? { ...floor, home } : floor));
  return { ...building, floors };
}

async function requestHome(picture: Blob, again: boolean, signal: AbortSignal): Promise<Omit<Home, "title" | "src">> {
  const { plan: raw, image } = await requestReading(picture, again, signal);
  const plan = buildPlan(raw);
  signal.throwIfAborted();
  return { ...image, raw, plan, uploadedPicture: picture };
}
