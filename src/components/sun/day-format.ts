import type { SunTimes } from "../../lib/sun.ts";

export const LAST_MINUTE = 1435;
const TWILIGHT_MINUTES = 30;

export function playableSpan({ sunrise, sunset }: SunTimes): { from: number; to: number } {
  const dawn = sunrise ?? 0;
  const dusk = sunset !== null && sunset > dawn ? sunset + TWILIGHT_MINUTES : LAST_MINUTE;
  return { from: Math.max(0, dawn - TWILIGHT_MINUTES), to: Math.min(LAST_MINUTE, dusk) };
}

export function daylightGradient({ sunrise, sunset }: SunTimes, startsLight: boolean): string {
  const changes = [sunrise, sunset].filter((minute) => minute !== null).toSorted((first, second) => first - second);
  const starts = [0, ...changes];
  const ends = [...changes, LAST_MINUTE];
  const bands = starts.map((start, index) => {
    const isLight = startsLight === (index % 2 === 0);
    const end = ends[index] ?? LAST_MINUTE;
    return `${isLight ? "var(--pencil)" : "var(--night)"} ${toPercent(start)} ${toPercent(end)}`;
  });
  return `linear-gradient(90deg, ${bands.join(", ")})`;
}

function toPercent(minute: number): string {
  return `${(minute / LAST_MINUTE) * 100}%`;
}

export function describeDay({ sunrise, sunset }: SunTimes, upAtNoon: boolean): string {
  if (sunrise === null && sunset === null) {
    return upAtNoon ? "The sun stays up all day." : "The sun doesn't rise on this day.";
  }
  const parts: string[] = [];
  if (sunrise !== null) {
    parts.push(`Sunrise ${formatClock(sunrise)}.`);
  }
  if (sunset !== null) {
    parts.push(`Sunset ${formatClock(sunset)}.`);
  }
  return parts.join(" ");
}

export function formatClock(minutes: number): string {
  const whole = Math.floor(minutes);
  const hour = Math.floor(whole / 60);
  const minute = String(whole % 60).padStart(2, "0");
  return `${hour % 12 || 12}:${minute} ${hour < 12 ? "AM" : "PM"}`;
}
