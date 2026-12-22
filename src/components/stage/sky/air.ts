import { AtmosphereParameters } from "@takram/three-atmosphere";
import { DataUtils, MathUtils, Vector3 } from "three";

import { clamp } from "../../../lib/plan/geometry.ts";
import { SKY_CHANNELS, SKY_COLUMNS, SKY_ROWS } from "../../../lib/sky-data.ts";
import type { SkyData } from "../../../lib/sky-data.ts";
import { cosDegrees, sinDegrees } from "../../../lib/sun.ts";

type Table = { numbers: Uint16Array; rows: number };
type Spot = { color: Vector3; redHaze: number };

const AIR = AtmosphereParameters.DEFAULT;
const THICKNESS = AIR.topRadius - AIR.bottomRadius;
const LONGEST = Math.sqrt(AIR.topRadius ** 2 - AIR.bottomRadius ** 2);
const LOWEST_SUN = airAhead(AIR.muSMin);
const HAZE_FADE = AIR.rayleighScattering.clone().divideScalar(AIR.rayleighScattering.x);
const HAZE_FOCUS = AIR.miePhaseFunctionG;
const VIEW_ANGLES = 8;
const SUN_HEIGHTS = SKY_COLUMNS / VIEW_ANGLES;
const NO_LIGHT = 1e-5;

export function skyRadiance({ scattering }: SkyData, sunAltitude: number, up: number, aside: number): Vector3 {
  const cosine =
    cosDegrees(up) * cosDegrees(sunAltitude) * cosDegrees(aside) + sinDegrees(up) * sinDegrees(sunAltitude);
  const table = { numbers: scattering, rows: SKY_ROWS };
  const row = airAhead(sinDegrees(up)) * (SKY_ROWS - 1);
  const column = sunColumn(sunAltitude);
  const angle = ((cosine + 1) / 2) * (VIEW_ANGLES - 1);
  const near = Math.min(VIEW_ANGLES - 2, Math.floor(angle));
  const { color, redHaze } = mixSpots(
    readTable(table, near * SUN_HEIGHTS + column, row),
    readTable(table, (near + 1) * SUN_HEIGHTS + column, row),
    angle - near,
  );
  const haze =
    color.x < NO_LIGHT
      ? new Vector3()
      : color
          .clone()
          .multiplyScalar(redHaze / color.x)
          .divide(HAZE_FADE);
  return color
    .multiplyScalar(airPhase(cosine))
    .addScaledVector(haze, hazePhase(cosine))
    .multiply(AIR.skyRadianceToRelativeLuminance);
}

export function sunRadiance({ sunlight }: SkyData, altitude: number): Vector3 {
  const column = airAhead(sinDegrees(altitude)) * (SKY_COLUMNS - 1);
  const { color } = readTable({ numbers: sunlight, rows: 1 }, column, 0);
  return color.multiply(AIR.solarIrradiance).multiply(AIR.sunRadianceToRelativeLuminance);
}

function airAhead(up: number): number {
  const rise = AIR.bottomRadius * up;
  return (Math.hypot(rise, LONGEST) - rise - THICKNESS) / (LONGEST - THICKNESS);
}

function sunColumn(altitude: number): number {
  const air = airAhead(sinDegrees(altitude));
  return (Math.max(1 - air / LOWEST_SUN, 0) / (1 + air)) * (SUN_HEIGHTS - 1);
}

function readTable(table: Table, x: number, y: number): Spot {
  const left = Math.floor(x);
  const top = Math.floor(y);
  const readRow = (row: number): Spot => mixSpots(readSpot(table, left, row), readSpot(table, left + 1, row), x - left);
  return mixSpots(readRow(top), readRow(top + 1), y - top);
}

function readSpot({ numbers, rows }: Table, column: number, row: number): Spot {
  const spot = clamp(row, 0, rows - 1) * SKY_COLUMNS + clamp(column, 0, SKY_COLUMNS - 1);
  const read = (channel: number): number => DataUtils.fromHalfFloat(numbers[spot * SKY_CHANNELS + channel] ?? 0);
  return { color: new Vector3(read(0), read(1), read(2)), redHaze: read(3) };
}

function mixSpots(from: Spot, to: Spot, share: number): Spot {
  return { color: from.color.lerp(to.color, share), redHaze: MathUtils.lerp(from.redHaze, to.redHaze, share) };
}

function airPhase(cosine: number): number {
  return (3 / (16 * Math.PI)) * (1 + cosine ** 2);
}

function hazePhase(cosine: number): number {
  const scale = ((3 / (8 * Math.PI)) * (1 - HAZE_FOCUS ** 2)) / (2 + HAZE_FOCUS ** 2);
  return (scale * (1 + cosine ** 2)) / (1 + HAZE_FOCUS ** 2 - 2 * HAZE_FOCUS * cosine) ** 1.5;
}
