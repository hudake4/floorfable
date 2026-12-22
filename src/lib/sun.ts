export type Place = { name: string; latitude: number; longitude: number; zone: string };
export type SunPosition = { altitude: number; azimuth: number };
export type SunSettings = { place: Place; date: string; minutes: number; facing: number };
export type SunTimes = { sunrise: number | null; sunset: number | null };
export type Direction = [x: number, y: number, z: number];

const DAY_MS = 86_400_000;
const MINUTE_MS = 60_000;
const MINUTES_PER_DAY = 1440;
const DEGREE = Math.PI / 180;
const BRIGHT_ENOUGH_ALTITUDE = 2;
const MID_MORNING = 600;
export const HORIZON = -0.833;

export function sinDegrees(degrees: number): number {
  return Math.sin(degrees * DEGREE);
}

export function cosDegrees(degrees: number): number {
  return Math.cos(degrees * DEGREE);
}

export function sunPosition(time: number, { latitude, longitude }: Pick<Place, "latitude" | "longitude">): SunPosition {
  const days = time / DAY_MS + 2_440_587.5 - 2_451_545;
  const { rightAscension, declination } = sunCoordinates(days);
  const hourAngle = 280.46062 + 360.98564737 * days + longitude - rightAscension;

  const altitude =
    Math.asin(
      sinDegrees(latitude) * sinDegrees(declination) +
        cosDegrees(latitude) * cosDegrees(declination) * cosDegrees(hourAngle),
    ) / DEGREE;
  const azimuth =
    Math.atan2(
      -cosDegrees(declination) * sinDegrees(hourAngle),
      sinDegrees(declination) * cosDegrees(latitude) -
        cosDegrees(declination) * cosDegrees(hourAngle) * sinDegrees(latitude),
    ) / DEGREE;
  return { altitude, azimuth: (azimuth + 360) % 360 };
}

function sunCoordinates(days: number): { rightAscension: number; declination: number } {
  const meanLongitude = 280.46 + 0.9856474 * days;
  const anomaly = 357.528 + 0.9856003 * days;
  const ecliptic = meanLongitude + 1.915 * sinDegrees(anomaly) + 0.02 * sinDegrees(2 * anomaly);
  const tilt = 23.439 - 0.0000004 * days;
  return {
    rightAscension: Math.atan2(cosDegrees(tilt) * sinDegrees(ecliptic), cosDegrees(ecliptic)) / DEGREE,
    declination: Math.asin(sinDegrees(tilt) * sinDegrees(ecliptic)) / DEGREE,
  };
}

export function startOfDay(date: string, zone: string): number {
  const noon = Date.parse(`${date}T12:00:00Z`);
  const firstGuess = clockAt(noon, zone) - noon;
  const offset = clockAt(noon - firstGuess, zone) - (noon - firstGuess);
  return noon - offset - DAY_MS / 2;
}

const clocks = new Map<string, Intl.DateTimeFormat>();

function clockFor(zone: string): Intl.DateTimeFormat {
  const known = clocks.get(zone);
  if (known) {
    return known;
  }
  const clock = new Intl.DateTimeFormat("en-US", {
    timeZone: zone,
    hourCycle: "h23",
    year: "numeric",
    month: "numeric",
    day: "numeric",
    hour: "numeric",
    minute: "numeric",
  });
  clocks.set(zone, clock);
  return clock;
}

function clockAt(time: number, zone: string): number {
  const parts = clockFor(zone).formatToParts(time);
  const read = (type: Intl.DateTimeFormatPartTypes): number => Number(parts.find((part) => part.type === type)?.value);
  return Date.UTC(read("year"), read("month") - 1, read("day"), read("hour"), read("minute"));
}

export function localTime(time: number, zone: string): { date: string; minutes: number } {
  const clock = new Date(clockAt(time, zone));
  return { date: clock.toISOString().slice(0, 10), minutes: clock.getUTCHours() * 60 + clock.getUTCMinutes() };
}

export function sunTimes(date: string, place: Place): SunTimes {
  const start = startOfDay(date, place.zone);
  let sunrise: number | null = null;
  let sunset: number | null = null;
  let wasUp = sunPosition(start, place).altitude > HORIZON;
  for (let minute = 1; minute < MINUTES_PER_DAY; minute++) {
    const isUp = sunPosition(start + minute * MINUTE_MS, place).altitude > HORIZON;
    if (isUp && !wasUp) {
      sunrise ??= minute;
    }
    if (!isUp && wasUp) {
      sunset = minute;
    }
    wasUp = isUp;
  }
  return { sunrise, sunset };
}

export function sunDirection({ altitude, azimuth }: SunPosition, facing: number): Direction {
  const turn = azimuth - facing;
  return [cosDegrees(altitude) * sinDegrees(turn), sinDegrees(altitude), -cosDegrees(altitude) * cosDegrees(turn)];
}

export function defaultSun(place: Place, now = Date.now()): SunSettings {
  const { date, minutes } = localTime(now, place.zone);
  const isLight = sunPosition(now, place).altitude > BRIGHT_ENOUGH_ALTITUDE;
  return { place, date, minutes: isLight ? minutes : MID_MORNING, facing: 0 };
}

export function sunAt({ place, date, minutes }: SunSettings): SunPosition {
  return sunPosition(startOfDay(date, place.zone) + minutes * MINUTE_MS, place);
}
