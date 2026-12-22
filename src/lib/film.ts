import { Color, Matrix3, Vector3 } from "three";

// The effects squeeze every colour through the ACES film curve on its way to the screen, the background's
// too. A sky meant to look a certain way has to be brightened first, by running the curve backwards.

const FROM_ACES = new Matrix3().set(1.60475, -0.53108, -0.07367, -0.10208, 1.10813, -0.00605, -0.00327, -0.07276, 1.07602).invert();
const TO_ACES = new Matrix3().set(0.59719, 0.35458, 0.04823, 0.076, 0.90834, 0.01566, 0.0284, 0.13383, 0.83777).invert();
/** Three.js brightens by this much before the curve. */
const EXPOSURE = 1 / 0.6;

/** Solves the curve, y = (v² + 0.0245786v - 0.000090537) / (0.983729v² + 0.432951v + 0.238081), for v. */
function uncurve(y: number): number {
  const a = 1 - 0.983729 * y;
  const b = 0.0245786 - 0.432951 * y;
  const c = -0.000090537 - 0.238081 * y;
  return (-b + Math.sqrt(b * b - 4 * a * c)) / (2 * a);
}

/** The colour to draw so that it reaches the screen as `wanted`. */
export function beforeFilm(wanted: string): Color {
  const { r, g, b } = new Color(wanted);
  const v = new Vector3(r, g, b).applyMatrix3(FROM_ACES);
  v.set(uncurve(Math.max(0, v.x)), uncurve(Math.max(0, v.y)), uncurve(Math.max(0, v.z)));
  v.applyMatrix3(TO_ACES).divideScalar(EXPOSURE);
  return new Color(v.x, v.y, v.z);
}
