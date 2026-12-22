"use client";

import dynamic from "next/dynamic";
import { useState } from "react";
import type { ReactNode } from "react";

import type { Units } from "../../lib/plan/units.ts";
import { SunPanel } from "../sun/SunPanel.tsx";
import { FloorPicker } from "./FloorPicker.tsx";
import { PlanSection } from "./PlanSection.tsx";
import { RoomTable } from "./RoomTable.tsx";
import { StageBar } from "./StageBar.tsx";
import { UploadBox } from "./UploadBox.tsx";
import { useFileDrop } from "./use-file-drop.ts";
import { useHomes } from "./use-homes.ts";
import { useSun } from "./use-sun.ts";
import { Warnings } from "./Warnings.tsx";

const Stage = dynamic(
  async () => {
    const { Stage: LoadedStage } = await import("../stage/Stage.tsx");
    return LoadedStage;
  },
  { ssr: false },
);

export function Studio(): ReactNode {
  const [units, setUnits] = useState<Units>("ft");
  const { home, building, mode, progress, problem, changeMode, upload, pick, readAgain, cancel } = useHomes();
  const { isOn, sun, toggle, change } = useSun();
  const { target, isDropping } = useFileDrop<HTMLElement>(upload);

  return (
    <main ref={target} className="studio">
      <section className="stage" aria-label={`3D model of ${home.title}`}>
        <Stage
          key={home.src}
          plan={home.plan}
          mode={mode}
          units={units}
          sun={isOn ? sun : null}
          onLeaveWalk={() => changeMode("model")}
        />
        <StageBar mode={mode} units={units} onChange={changeMode} />
      </section>

      <SunPanel on={isOn} sun={sun} onToggle={toggle} onChange={change} />

      <aside className="sheet">
        <header>
          <h1>Floorfable</h1>
          <p>Upload a floor plan and walk through it in 3D.</p>
        </header>
        <UploadBox progress={progress} problem={problem} onFile={upload} onCancel={cancel} />
        {building && <FloorPicker building={building} shownHome={home} progress={progress} onPick={pick} />}
        <PlanSection
          home={home}
          units={units}
          busy={progress !== null}
          onChangeUnits={setUnits}
          onReadAgain={readAgain}
        />
        <RoomTable plan={home.plan} units={units} />
        <Warnings warnings={home.plan.warnings} />
      </aside>

      {isDropping && <div className="drop">Drop the floor plan to upload it</div>}
    </main>
  );
}
