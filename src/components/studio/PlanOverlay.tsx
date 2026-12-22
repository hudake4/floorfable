import type { ReactNode } from "react";

import type { Pixel, RawPlan } from "../../lib/plan/schema.ts";
import { withKeys } from "../../lib/with-keys.ts";

type PlanOverlayProps = { title: string; src: string; width: number; height: number; raw: RawPlan };

export function PlanOverlay({ title, src, width, height, raw }: PlanOverlayProps): ReactNode {
  const stroke = Math.max(width, height) / 160;
  return (
    <svg
      className="overlay"
      viewBox={`0 0 ${width} ${height}`}
      role="img"
      aria-label={`${title} with the walls, doors and windows that were found marked on it`}
    >
      <image href={src} width={width} height={height} preserveAspectRatio="none" />
      {withKeys(raw.walls, describeEnds).map(({ key, item: { start, end } }) => (
        <line key={key} className="wall" x1={start.x} y1={start.y} x2={end.x} y2={end.y} strokeWidth={stroke} />
      ))}
      {withKeys(raw.openings, describeEnds).map(({ key, item: { kind, start, end } }) => (
        <line
          key={key}
          className={kind === "window" ? "window" : "door"}
          x1={start.x}
          y1={start.y}
          x2={end.x}
          y2={end.y}
          strokeWidth={stroke * 1.8}
        />
      ))}
    </svg>
  );
}

function describeEnds({ start, end }: { start: Pixel; end: Pixel }): string {
  return `${start.x},${start.y},${end.x},${end.y}`;
}
