import { Color, Matrix3, Vector3 } from "three";

const FROM_ACES = new Matrix3()
  .set(1.60475, -0.53108, -0.07367, -0.10208, 1.10813, -0.00605, -0.00327, -0.07276, 1.07602)
  .invert();
const TO_ACES = new Matrix3()
  .set(0.59719, 0.35458, 0.04823, 0.076, 0.90834, 0.01566, 0.0284, 0.13383, 0.83777)
  .invert();
const EXPOSURE = 1 / 0.6;

export function beforeFilm(wanted: string): Color {
  const { r: red, g: green, b: blue } = new Color(wanted);
  const light = new Vector3(red, green, blue).applyMatrix3(FROM_ACES);
  light.set(undoCurve(light.x), undoCurve(light.y), undoCurve(light.z));
  light.applyMatrix3(TO_ACES).divideScalar(EXPOSURE);
  return new Color(light.x, light.y, light.z);
}

function undoCurve(shown: number): number {
  const target = Math.max(0, shown);
  const square = 1 - 0.983729 * target;
  const linear = 0.0245786 - 0.432951 * target;
  const constant = -0.000090537 - 0.238081 * target;
  return (-linear + Math.sqrt(linear * linear - 4 * square * constant)) / (2 * square);
}
