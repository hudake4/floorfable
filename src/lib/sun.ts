// Where the sun is, and what its light looks like, for a place, date and time.

export type Place = { name: string; latitude: number; longitude: number; zone: string };
/** Azimuth is a compass bearing: 0 north, 90 east. Both angles are in degrees. */
export type SunPosition = { altitude: number; azimuth: number };
export type SunSettings = {
  place: Place;
  /** YYYY-MM-DD */
  date: string;
  /** Minutes after midnight on that place's clocks. */
  minutes: number;
  /** The compass bearing that the top of the plan points to. */
  facing: number;
};

const DAY = 86_400_000;
const RAD = Math.PI / 180;
/** The sun's top edge touches the horizon here, because of its size and the bending of light. */
export const HORIZON = -0.833;

const sin = (degrees: number) => Math.sin(degrees * RAD);
const cos = (degrees: number) => Math.cos(degrees * RAD);

/** The low-precision formulas of the Astronomical Almanac, good to about 0.01 degrees until 2050. */
export function sunPosition(time: number, { latitude, longitude }: Pick<Place, "latitude" | "longitude">): SunPosition {
  const days = time / DAY + 2440587.5 - 2451545;
  const meanLongitude = 280.46 + 0.9856474 * days;
  const anomaly = 357.528 + 0.9856003 * days;
  const ecliptic = meanLongitude + 1.915 * sin(anomaly) + 0.02 * sin(2 * anomaly);
  const tilt = 23.439 - 0.0000004 * days;
  const rightAscension = Math.atan2(cos(tilt) * sin(ecliptic), cos(ecliptic)) / RAD;
  const declination = Math.asin(sin(tilt) * sin(ecliptic)) / RAD;
  const hourAngle = 280.46062 + 360.98564737 * days + longitude - rightAscension;

  const altitude = Math.asin(sin(latitude) * sin(declination) + cos(latitude) * cos(declination) * cos(hourAngle)) / RAD;
  const azimuth =
    Math.atan2(-cos(declination) * sin(hourAngle), sin(declination) * cos(latitude) - cos(declination) * cos(hourAngle) * sin(latitude)) / RAD;
  return { altitude, azimuth: (azimuth + 360) % 360 };
}

/** The moment a day starts in a time zone. Uses the clock in force at noon, so summer time is right all day. */
export function startOfDay(date: string, zone: string): number {
  const noon = Date.parse(`${date}T12:00:00Z`);
  let offset = 0;
  // The first pass can land on the wrong side of a clock change; the second can't.
  for (let i = 0; i < 2; i++) offset = clockAt(noon - offset, zone) - (noon - offset);
  return noon - offset - DAY / 2;
}

/** Making one of these is slow, and playing the day needs several for every frame. */
const clocks = new Map<string, Intl.DateTimeFormat>();

function clockFor(zone: string): Intl.DateTimeFormat {
  let clock = clocks.get(zone);
  if (!clock) {
    clock = new Intl.DateTimeFormat("en-US", {
      timeZone: zone,
      hourCycle: "h23",
      year: "numeric",
      month: "numeric",
      day: "numeric",
      hour: "numeric",
      minute: "numeric",
    });
    clocks.set(zone, clock);
  }
  return clock;
}

/** What a time zone's clocks show, written as if it were UTC. */
function clockAt(time: number, zone: string): number {
  const parts = clockFor(zone).formatToParts(time);
  const get = (type: string) => Number(parts.find((p) => p.type === type)!.value);
  return Date.UTC(get("year"), get("month") - 1, get("day"), get("hour"), get("minute"));
}

/** The date and time a place's clocks show. */
export function localTime(time: number, zone: string): { date: string; minutes: number } {
  const clock = new Date(clockAt(time, zone));
  return { date: clock.toISOString().slice(0, 10), minutes: clock.getUTCHours() * 60 + clock.getUTCMinutes() };
}

/** In minutes after midnight. Near the poles there can be no sunrise or sunset, or a sunset just after midnight. */
export type SunTimes = { sunrise: number | null; sunset: number | null };

export function sunTimes(date: string, place: Place): SunTimes {
  const start = startOfDay(date, place.zone);
  let sunrise: number | null = null;
  let sunset: number | null = null;
  let wasUp = sunPosition(start, place).altitude > HORIZON;
  for (let minute = 1; minute < 1440; minute++) {
    const up = sunPosition(start + minute * 60_000, place).altitude > HORIZON;
    if (up && !wasUp) sunrise ??= minute;
    if (!up && wasUp) sunset = minute;
    wasUp = up;
  }
  return { sunrise, sunset };
}

export type Direction = [x: number, y: number, z: number];

/** Points from the model to the sun. On the plan, x runs right and z runs down the page. */
export function sunDirection({ altitude, azimuth }: SunPosition, facing: number): Direction {
  const turn = azimuth - facing;
  return [cos(altitude) * sin(turn), sin(altitude), -cos(altitude) * cos(turn)];
}

type Rgb = [number, number, number];
export type Daylight = {
  sun: { color: string; intensity: number };
  sky: { color: string; bounce: string; intensity: number };
  /** The sky as seen through a window. */
  view: string;
};

/** How daylight changes as the sun climbs. Night stays bright enough to find your way around. */
const STAGES: { altitude: number; sun: Rgb; sky: Rgb; bounce: Rgb; view: Rgb; brightness: number }[] = [
  { altitude: -12, sun: [255, 110, 50], sky: [138, 158, 212], bounce: [112, 120, 160], view: [14, 22, 44], brightness: 0.95 },
  { altitude: -6, sun: [255, 110, 50], sky: [158, 172, 216], bounce: [134, 136, 164], view: [52, 68, 112], brightness: 1.05 },
  { altitude: 0, sun: [255, 120, 58], sky: [218, 204, 210], bounce: [186, 168, 160], view: [232, 170, 140], brightness: 1.3 },
  { altitude: 6, sun: [255, 172, 104], sky: [228, 228, 234], bounce: [208, 196, 182], view: [218, 212, 206], brightness: 1.5 },
  { altitude: 20, sun: [255, 224, 184], sky: [232, 240, 248], bounce: [220, 214, 202], view: [176, 208, 228], brightness: 1.7 },
  { altitude: 50, sun: [255, 244, 228], sky: [234, 242, 251], bounce: [226, 221, 210], view: [156, 200, 230], brightness: 1.8 },
];
const FULL_SUN = 7.5;

export function daylight(altitude: number): Daylight {
  const above = STAGES.findIndex((s) => s.altitude >= altitude);
  const next = above === -1 ? STAGES.length - 1 : Math.max(1, above);
  const [a, b] = [STAGES[next - 1]!, STAGES[next]!];
  const t = Math.min(1, Math.max(0, (altitude - a.altitude) / (b.altitude - a.altitude)));
  const mix = (from: Rgb, to: Rgb) => `rgb(${from.map((v, i) => Math.round(v + (to[i]! - v) * t)).join(", ")})`;
  return {
    sun: { color: mix(a.sun, b.sun), intensity: FULL_SUN * sunStrength(altitude) },
    sky: { color: mix(a.sky, b.sky), bounce: mix(a.bounce, b.bounce), intensity: a.brightness + (b.brightness - a.brightness) * t },
    view: mix(a.view, b.view),
  };
}

/** The share of sunlight left after crossing the air, which is about 38 times thicker at the horizon. */
export function sunStrength(altitude: number): number {
  if (altitude <= HORIZON) return 0;
  const up = Math.max(0, altitude);
  const air = 1 / (sin(up) + 0.50572 * (up + 6.07995) ** -1.6364);
  // Fades out as the last of the sun's disc sinks.
  const disc = Math.min(1, (altitude - HORIZON) / (2 * -HORIZON));
  return 0.7 ** (air ** 0.678) * disc;
}

/** Starts now, or at ten in the morning if it's dark, since a dark model is a poor first look. */
export function defaultSun(place: Place, now = Date.now()): SunSettings {
  const { date, minutes } = localTime(now, place.zone);
  const up = sunPosition(now, place).altitude > 2;
  return { place, date, minutes: up ? minutes : 600, facing: 0 };
}

export const sunAt = ({ place, date, minutes }: SunSettings) => sunPosition(startOfDay(date, place.zone) + minutes * 60_000, place);
