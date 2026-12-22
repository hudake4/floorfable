import sharp from "sharp";
import type { Pixel, RawPlan } from "../../src/lib/plan/schema.ts";

export type Drawing = {
  plan: RawPlan;
  width: number;
  height: number;
  /** Room sizes and overall measurements are printed in these units, or left off. */
  units: { name: "ft" | "m"; pixelsPerUnit: number } | null;
  walls: "solid" | "hollow";
  /** Boxes standing in for furniture: x, y, width and height in pixels. */
  furniture?: [number, number, number, number][];
  /** Makes it look like a small, blurry, unevenly lit photo of a printout. */
  worn?: boolean;
};

const INK = "#111";
const line = (a: Pixel, b: Pixel, stroke: string, width: number, extra = "") =>
  `<line x1="${a.x}" y1="${a.y}" x2="${b.x}" y2="${b.y}" stroke="${stroke}" stroke-width="${width}" ${extra}/>`;
const text = (x: number, y: number, size: number, value: string, extra = "") =>
  `<text x="${x}" y="${y}" font-size="${size}" text-anchor="middle" font-family="Helvetica, Arial, sans-serif" fill="${INK}" ${extra}>${value.replaceAll('"', "&quot;")}</text>`;

export async function draw(drawing: Drawing): Promise<Buffer> {
  const { plan, width, height, units } = drawing;
  const xs = plan.walls.flatMap((w) => [w.start.x, w.end.x]);
  const ys = plan.walls.flatMap((w) => [w.start.y, w.end.y]);
  const [left, right, top, bottom] = [Math.min(...xs), Math.max(...xs), Math.min(...ys), Math.max(...ys)];
  const zoom = Math.max(right - left, bottom - top) / 1200;

  const outlines = plan.walls.map((w) => line(w.start, w.end, INK, w.thickness, 'stroke-linecap="square"'));
  const hollows = drawing.walls === "hollow" ? plan.walls.map((w) => line(w.start, w.end, "#fff", w.thickness - 4 * zoom, 'stroke-linecap="square"')) : [];
  const furniture = (drawing.furniture ?? []).map(
    ([x, y, w, h]) => `<rect x="${x}" y="${y}" width="${w}" height="${h}" rx="${6 * zoom}" fill="none" stroke="#777" stroke-width="${1.5 * zoom}"/>`,
  );

  const openings = plan.openings.map((o) => {
    const size = Math.hypot(o.end.x - o.start.x, o.end.y - o.start.y);
    const along = { x: (o.end.x - o.start.x) / size, y: (o.end.y - o.start.y) / size };
    const thickness = plan.walls.find((w) => liesOn(o, w))!.thickness;
    // Up the page for a level wall and to the left for an upright one.
    const side = Math.abs(along.y) > Math.abs(along.x) ? 1 : -1;
    const shift = (p: Pixel, by: number): Pixel => ({ x: p.x + side * along.y * by, y: p.y - side * along.x * by });
    const parts = [line(o.start, o.end, "#fff", thickness + 2)];
    if (o.kind === "window") {
      for (const by of [-thickness / 2, 0, thickness / 2]) parts.push(line(shift(o.start, by), shift(o.end, by), INK, 2 * zoom));
    } else if (drawing.walls === "hollow") {
      for (const p of [o.start, o.end]) parts.push(line(shift(p, -thickness / 2), shift(p, thickness / 2), INK, 2 * zoom));
    }
    if (o.kind === "door") {
      const tip = shift(o.start, -size);
      const sweep = along.x > 0.5 ? 1 : 0;
      parts.push(line(o.start, tip, INK, 3 * zoom));
      parts.push(`<path d="M ${tip.x} ${tip.y} A ${size} ${size} 0 0 ${sweep} ${o.end.x} ${o.end.y}" fill="none" stroke="${INK}" stroke-width="${1.5 * zoom}"/>`);
    }
    return parts.join("");
  });

  const print = (pixels: number) => {
    const size = pixels / units!.pixelsPerUnit;
    if (units!.name === "m") return `${size.toFixed(2)} m`;
    const inches = Math.round(size * 12);
    return `${Math.floor(inches / 12)}'${inches % 12 ? `-${inches % 12}"` : ""}`;
  };

  const labels = plan.rooms.map((r) => {
    const rx = r.corners.map((c) => c.x);
    const ry = r.corners.map((c) => c.y);
    const [w, h] = [Math.max(...rx) - Math.min(...rx), Math.max(...ry) - Math.min(...ry)];
    const [x, y] = [Math.min(...rx) + w / 2, Math.min(...ry) + h / 2];
    const size = Math.min(24 * zoom, (w / r.name.length) * 1.3);
    return text(x, y - 4 * zoom, size, r.name.toUpperCase()) + (units ? text(x, y + size * 0.9, size * 0.8, `${print(w)} x ${print(h)}`) : "");
  });

  const measurements: string[] = [];
  if (units) {
    const gap = 70 * zoom;
    const tick = (p: Pixel) => line({ x: p.x - 8 * zoom, y: p.y + 8 * zoom }, { x: p.x + 8 * zoom, y: p.y - 8 * zoom }, INK, 2 * zoom);
    const across: [Pixel, Pixel] = [{ x: left, y: top - gap }, { x: right, y: top - gap }];
    const down: [Pixel, Pixel] = [{ x: left - gap, y: top }, { x: left - gap, y: bottom }];
    const middle = { x: left - gap - 12 * zoom, y: (top + bottom) / 2 };
    measurements.push(
      ...[across, down].flatMap(([a, b]) => [line(a, b, INK, 1.5 * zoom), tick(a), tick(b)]),
      text((left + right) / 2, top - gap - 12 * zoom, 22 * zoom, print(right - left)),
      text(middle.x, middle.y, 22 * zoom, print(bottom - top), `transform="rotate(-90 ${middle.x} ${middle.y})"`),
    );
  }

  const svg = `<svg xmlns="http://www.w3.org/2000/svg" width="${width}" height="${height}"><rect width="100%" height="100%" fill="#fff"/>
${[...outlines, ...hollows, ...furniture, ...openings, ...labels, ...measurements].join("\n")}</svg>`;
  const clean = sharp(Buffer.from(svg)).flatten({ background: "#fff" });
  if (!drawing.worn) return clean.png({ palette: true }).toBuffer();

  const shade = `<svg xmlns="http://www.w3.org/2000/svg" width="${width}" height="${height}"><defs><linearGradient id="g" x2="1" y2="1">
<stop stop-color="#fffdf2"/><stop offset="1" stop-color="#b9b3a4"/></linearGradient></defs><rect width="100%" height="100%" fill="url(#g)"/></svg>`;
  return clean.composite([{ input: Buffer.from(shade), blend: "multiply" }]).blur(0.8).jpeg({ quality: 45 }).toBuffer();
}

function liesOn(o: RawPlan["openings"][number], w: RawPlan["walls"][number]): boolean {
  const length = Math.hypot(w.end.x - w.start.x, w.end.y - w.start.y);
  return [o.start, o.end].every((p) => {
    const along = ((p.x - w.start.x) * (w.end.x - w.start.x) + (p.y - w.start.y) * (w.end.y - w.start.y)) / length;
    const across = ((p.x - w.start.x) * (w.end.y - w.start.y) - (p.y - w.start.y) * (w.end.x - w.start.x)) / length;
    return Math.abs(across) < 1 && along > -1 && along < length + 1;
  });
}
