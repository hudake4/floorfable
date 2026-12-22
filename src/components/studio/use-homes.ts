import { buildPlan } from "../../lib/plan/build.ts";
import type { ViewMode } from "../stage/view-mode.ts";
import { requestReading } from "./api.ts";
import type { Building, FloorChoice, Home } from "./home.ts";
import { openFile } from "./open-file.ts";
import { useLatestJob } from "./use-latest-job.ts";
import type { Progress } from "./use-latest-job.ts";
import { useShownHome } from "./use-shown-home.ts";

type LoadHome = (signal: AbortSignal) => Promise<Omit<Home, "src"> & { uploadedPicture: Blob }>;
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
  changeHome: (src: string, change: Partial<Home>) => void;
  openHome: (load: LoadHome) => void;
  cancel: () => void;
};

export function useHomes(onSignedOut: () => void): Homes {
  const { home, building, mode, changeMode, show, setBuilding, changeHome, createUrl } = useShownHome();
  const { progress, problem, report, clearProblem, run, cancel } = useLatestJob(onSignedOut);

  async function read({ picture, title, again, signal }: Reading): Promise<Home> {
    report({ task: `Reading ${title}`, patience: "A detailed plan can take a few minutes.", picture });
    const reading = await requestHome(picture, again, signal);
    return { ...reading, title, src: createUrl(picture) };
  }

  async function open(file: File, signal: AbortSignal): Promise<void> {
    report({ task: `Looking for floors in ${file.name}`, patience: "Usually under 15 seconds.", picture: null });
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

  function readAndRemember(reading: Omit<Reading, "signal">, saved: Home["saved"]): void {
    void run(async (signal) => {
      const next = { ...(await read({ ...reading, signal })), saved };
      setBuilding((now) => now && rememberHome(now, next));
      show(next);
    });
  }

  function pick({ home: savedHome, picture, name }: FloorChoice): void {
    if (savedHome) {
      clearProblem();
      show(savedHome);
    } else {
      readAndRemember({ picture, title: name, again: false }, null);
    }
  }

  function openHome(load: LoadHome): void {
    void run(async (signal) => {
      report({ task: "Opening your Fable", patience: "This usually takes a second or two.", picture: null });
      const loaded = await load(signal);
      show({ ...loaded, src: createUrl(loaded.uploadedPicture) });
      setBuilding(null);
    });
  }

  return {
    home,
    building,
    mode,
    progress,
    problem,
    changeMode,
    upload: (file) => {
      void run(async (signal) => open(file, signal));
    },
    pick,
    readAgain: (picture) => readAndRemember({ picture, title: home.title, again: true }, home.saved),
    changeHome,
    openHome,
    cancel,
  };
}

function rememberHome(building: Building, home: Home): Building {
  const floors = building.floors.map((floor) => (floor.picture === home.uploadedPicture ? { ...floor, home } : floor));
  return { ...building, floors };
}

async function requestHome(picture: Blob, again: boolean, signal: AbortSignal): Promise<Omit<Home, "title" | "src">> {
  const { plan: raw, image } = await requestReading(picture, again, signal);
  const plan = buildPlan(raw);
  signal.throwIfAborted();
  return { ...image, raw, plan, uploadedPicture: picture, saved: null };
}
