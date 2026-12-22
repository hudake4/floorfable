import type { ReactNode } from "react";

import type { Units } from "../../lib/plan/units.ts";
import { Switch } from "../Switch.tsx";
import type { Home } from "./home.ts";
import { PlanOverlay } from "./PlanOverlay.tsx";

type PlanSectionProps = {
  home: Home;
  units: Units;
  busy: boolean;
  onChangeUnits: (units: Units) => void;
  onReadAgain: (picture: Blob) => void;
};

export function PlanSection({ home, units, busy, onChangeUnits, onReadAgain }: PlanSectionProps): ReactNode {
  const { uploadedPicture } = home;
  return (
    <section>
      <div className="heading-row">
        <h2>{home.title}</h2>
        <Switch
          label="Units"
          isSmall
          options={[
            { value: "ft", label: "Feet" },
            { value: "m", label: "Meters" },
          ]}
          value={units}
          onChange={onChangeUnits}
        />
      </div>
      <PlanOverlay title={home.title} src={home.src} width={home.width} height={home.height} raw={home.raw} />
      <p className="key">
        <span className="wall">Wall</span> <span className="door">Door or passage</span>{" "}
        <span className="window">Window</span>
      </p>
      {uploadedPicture && !busy && (
        <p className="again">
          Something wrong?{" "}
          <button type="button" onClick={() => onReadAgain(uploadedPicture)}>
            Read this plan again
          </button>{" "}
          with a more careful model.
        </p>
      )}
    </section>
  );
}
