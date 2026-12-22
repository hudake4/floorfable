import type { Place } from "../../lib/sun.ts";

export const MY_LOCATION = "My location";
const LOCATION_TIMEOUT_MS = 15_000;

export function findMyLocation(onFound: (place: Place) => void, onFailure: () => void): void {
  if (!("geolocation" in navigator)) {
    onFailure();
    return;
  }
  navigator.geolocation.getCurrentPosition(
    ({ coords }) =>
      onFound({
        name: MY_LOCATION,
        latitude: hideExactHome(coords.latitude),
        longitude: hideExactHome(coords.longitude),
        zone: new Intl.DateTimeFormat().resolvedOptions().timeZone,
      }),
    onFailure,
    { timeout: LOCATION_TIMEOUT_MS },
  );
}

function hideExactHome(degrees: number): number {
  return Math.round(degrees * 10) / 10;
}
