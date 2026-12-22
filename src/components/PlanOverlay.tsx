import type { RawPlan } from "../lib/plan/schema.ts";

type Props = { title: string; src: string; width: number; height: number; raw: RawPlan };

/** The uploaded picture with what Claude found drawn on top, so mistakes are easy to spot. */
export function PlanOverlay({ title, src, width, height, raw }: Props) {
  const stroke = Math.max(width, height) / 160;
  return (
    <svg className="overlay" viewBox={`0 0 ${width} ${height}`} role="img" aria-label={`${title} with the walls, doors and windows that were found marked on it`}>
      <image href={src} width={width} height={height} preserveAspectRatio="none" />
      {raw.walls.map((w, i) => (
        <line key={i} className="wall" x1={w.start.x} y1={w.start.y} x2={w.end.x} y2={w.end.y} strokeWidth={stroke} />
      ))}
      {raw.openings.map((o, i) => (
        <line
          key={i}
          className={o.kind === "window" ? "window" : "door"}
          x1={o.start.x}
          y1={o.start.y}
          x2={o.end.x}
          y2={o.end.y}
          strokeWidth={stroke * 1.8}
        />
      ))}
    </svg>
  );
}
