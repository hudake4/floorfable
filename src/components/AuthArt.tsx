import type { CSSProperties } from "react";

// Outer walls, then inner walls. Gaps in them are doorways.
const OUTER = "M130 330H480V50H40V330H90";
const INNER = [
  "M190 50V140",
  "M190 170V190",
  "M260 50V140",
  "M260 170V190",
  "M190 130H205",
  "M235 130H260",
  "M40 190H205",
  "M235 190H480",
  "M300 190V235",
  "M300 285V330",
];
const WINDOWS = ["M70 50H150", "M310 50H430", "M480 80V150", "M480 230V300", "M340 330H440", "M40 230V300"];
// Door leaf and swing, one per doorway.
const DOORS = [
  "M205 190V220A30 30 0 0 0 235 190",
  "M205 130V100A30 30 0 0 1 235 130",
  "M190 140H160A30 30 0 0 0 190 170",
  "M260 140H290A30 30 0 0 1 260 170",
  "M90 330V290A40 40 0 0 1 130 330",
];
const ROOMS: { name: string; x: number; y: number; size: string }[] = [
  { name: "Bedroom 1", x: 115, y: 122, size: "168 sq ft" },
  { name: "Bath", x: 225, y: 86, size: "" },
  { name: "Bedroom 2", x: 370, y: 122, size: "216 sq ft" },
  { name: "Living room", x: 150, y: 250, size: "352 sq ft" },
  { name: "Kitchen", x: 390, y: 262, size: "288 sq ft" },
];
const WALK = "M110 352V304H222V155H334";

const step = (n: number): CSSProperties => ({ "--i": n }) as CSSProperties;

/**
 * A floor plan that draws itself, then a dot walks through it. Pure decoration:
 * it is hidden from screen readers and holds still for anyone who asks for less motion.
 */
export function AuthArt() {
  return (
    <svg className="plan-art" viewBox="0 0 520 380" preserveAspectRatio="xMidYMid meet" aria-hidden="true" focusable="false">
      <g className="dims">
        <path d="M40 22H480M40 15V29M480 15V29M14 50V330M7 50H21M7 330H21" />
        <text x="260" y="14" textAnchor="middle">
          44′ 0″
        </text>
        <text x="0" y="0" textAnchor="middle" transform="translate(11 190) rotate(-90)">
          28′ 0″
        </text>
      </g>

      <g className="walls">
        <path className="draw outer" d={OUTER} pathLength={1} style={step(0)} />
        {INNER.map((d, i) => (
          <path key={d} className="draw inner" d={d} pathLength={1} style={step(2 + i * 0.35)} />
        ))}
      </g>

      <g className="windows">
        {WINDOWS.map((d, i) => (
          <path key={d} className="draw" d={d} pathLength={1} style={step(5 + i * 0.25)} />
        ))}
      </g>

      <g className="doors">
        {DOORS.map((d, i) => (
          <path key={d} className="draw" d={d} pathLength={1} style={step(6 + i * 0.3)} />
        ))}
      </g>

      <g className="rooms">
        {ROOMS.map((room, i) => (
          <text key={room.name} className="room" x={room.x} y={room.y} textAnchor="middle" style={step(7 + i * 0.2)}>
            <tspan className="room-name">{room.name.toUpperCase()}</tspan>
            {room.size && (
              <tspan className="room-size" x={room.x} dy="14">
                {room.size}
              </tspan>
            )}
          </text>
        ))}
      </g>

      <path className="walk-path" d={WALK} />
      <g className="walker" style={{ offsetPath: `path("${WALK}")` }}>
        <circle className="walker-halo" r="13" />
        <circle className="walker-dot" r="5.5" />
      </g>
    </svg>
  );
}
