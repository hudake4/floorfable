import { Color, Matrix3, ShaderChunk, Vector3 } from "three";
import { describe, expect, it } from "vitest";

import { daylight } from "../../../lib/daylight.ts";
import { beforeFilm } from "./before-film.ts";

function readMatrix(name: string): Matrix3 {
  const code = ShaderChunk.tonemapping_pars_fragment;
  const [body = ""] = code.slice(code.indexOf(`mat3 ${name}`)).split(");\n");
  const numbers = body.replaceAll(/\/\/.*$/gmu, "").match(/-?\d+\.\d+/gu) ?? [];
  return new Matrix3().fromArray(numbers.slice(0, 9).map(Number));
}

const filmCurve = (light: number) =>
  (light * (light + 0.0245786) - 0.000090537) / (light * (0.983729 * light + 0.432951) + 0.238081);

function showOnFilm({ r: red, g: green, b: blue }: Color): Color {
  const light = new Vector3(red, green, blue).divideScalar(0.6).applyMatrix3(readMatrix("ACESInputMat"));
  light.set(filmCurve(light.x), filmCurve(light.y), filmCurve(light.z)).applyMatrix3(readMatrix("ACESOutputMat"));
  return new Color(light.x, light.y, light.z);
}

describe("beforeFilm", () => {
  const skies = [-12, -6, 0, 6, 20, 50].map((altitude) => daylight(altitude).view);

  it.each(["#1e5a4e", "#cfe2e8", ...skies])("brings %s back to itself", (wanted) => {
    const [red, green, blue] = showOnFilm(beforeFilm(wanted)).toArray();
    const original = new Color(wanted);

    expect(red).toBeCloseTo(original.r, 3);
    expect(green).toBeCloseTo(original.g, 3);
    expect(blue).toBeCloseTo(original.b, 3);
  });

  it("brightens a sky more than a shadow", () => {
    expect(beforeFilm("#ffffff").g).toBeGreaterThan(2);
    expect(beforeFilm("#000000").g).toBeLessThan(0.01);
  });
});
