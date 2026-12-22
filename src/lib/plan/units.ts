export type Units = "ft" | "m";

const FEET_PER_METER = 3.28084;

export function formatLength(meters: number, units: Units): string {
  if (units === "m") {
    return `${meters.toFixed(1)} m`;
  }
  const inches = Math.round(meters * FEET_PER_METER * 12);
  const rest = inches % 12;
  return rest > 0 ? `${Math.floor(inches / 12)} ft ${rest} in` : `${inches / 12} ft`;
}

export function formatArea(squareMeters: number, units: Units): string {
  return units === "m"
    ? `${squareMeters.toFixed(1)} m²`
    : `${Math.round(squareMeters * FEET_PER_METER ** 2).toLocaleString("en-US")} sq ft`;
}
