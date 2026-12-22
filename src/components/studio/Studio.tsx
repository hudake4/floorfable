"use client";

import { useState } from "react";
import type { ReactNode } from "react";

import type { FableSettings } from "../../lib/fable.ts";
import type { Units } from "../../lib/plan/units.ts";
import type { User } from "../../lib/user.ts";
import { useSession } from "../account/use-session.ts";
import { LazyStage } from "../LazyStage.tsx";
import { SunPanel } from "../sun/SunPanel.tsx";
import { FablesSection } from "./FablesSection.tsx";
import { FloorPicker } from "./FloorPicker.tsx";
import { PlanDetails } from "./PlanDetails.tsx";
import { StageBar } from "./StageBar.tsx";
import { UploadBox } from "./UploadBox.tsx";
import { useFileDrop } from "./use-file-drop.ts";
import { useHomes } from "./use-homes.ts";
import { useSun } from "./use-sun.ts";

export function Studio({ user }: { user: User | null }): ReactNode {
  const [units, setUnits] = useState<Units>("ft");
  const { wasSignedOut, noteSignedOut } = useSession();
  const homes = useHomes(noteSignedOut);
  const { home, building, mode, progress, problem, changeMode, upload, pick, readAgain, cancel } = homes;
  const [furnished, setFurnished] = useState(true);
  const { isOn, sun, timesRestored, toggle, change, restore } = useSun();
  const { target, isDropping } = useFileDrop<HTMLElement>(upload);

  function restoreSettings(settings: FableSettings): void {
    setUnits(settings.units);
    restore(settings.sun);
  }

  return (
    <main ref={target} className="studio">
      <section className="stage" aria-label={`3D model of ${home.title}`}>
        <LazyStage
          key={home.src}
          plan={home.plan}
          mode={mode}
          units={units}
          sun={isOn ? sun : null}
          furnished={furnished}
          onLeaveWalk={() => changeMode("model")}
        />
        <StageBar mode={mode} units={units} furnished={furnished} onChange={changeMode} onFurnish={setFurnished} />
      </section>

      <SunPanel key={timesRestored} on={isOn} sun={sun} onToggle={toggle} onChange={change} />

      <aside className="sheet">
        <header>
          <h1>Upload a floor plan and walk through it in 3D.</h1>
        </header>
        <UploadBox
          isSignedIn={user !== null && !wasSignedOut}
          progress={progress}
          problem={problem}
          onFile={upload}
          onCancel={cancel}
        />
        <FablesSection
          user={user}
          wasSignedOut={wasSignedOut}
          homes={homes}
          settings={{ units, sun: { on: isOn, settings: sun } }}
          onRestore={restoreSettings}
          onSignedOut={noteSignedOut}
        />
        {building && <FloorPicker building={building} shownHome={home} progress={progress} onPick={pick} />}
        <PlanDetails
          home={home}
          units={units}
          busy={progress !== null}
          onChangeUnits={setUnits}
          onReadAgain={readAgain}
        />
      </aside>

      {isDropping && <div className="drop">Drop the floor plan to upload it</div>}
    </main>
  );
}
