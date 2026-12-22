import { Color, Matrix3, ShaderChunk, Vector3 } from "three";
import { describe, expect, it } from "vitest";
import { beforeFilm } from "./film.ts";
import { daylight } from "./sun.ts";

/** Three.js's ACESFilmicToneMapping, using the numbers from its own shader so an upgrade can't drift from ours. */
function film(color: Color): Color {
  const code = ShaderChunk.tonemapping_pars_fragment;
  const matrix = (name: string) => {
    const body = code.slice(code.indexOf(`mat3 ${name}`)).split(");\n")[0]!.replace(/\/\/.*$/gm, "");
    const numbers = body.match(/-?\d+\.\d+/g)!.map(Number);
    return new Matrix3().fromArray(numbers.slice(0, 9));
  };
  const curve = (v: number) => (v * (v + 0.0245786) - 0.000090537) / (v * (0.983729 * v + 0.432951) + 0.238081);
  const v = new Vector3(color.r, color.g, color.b).divideScalar(0.6).applyMatrix3(matrix("ACESInputMat"));
  v.set(curve(v.x), curve(v.y), curve(v.z)).applyMatrix3(matrix("ACESOutputMat"));
  return new Color(v.x, v.y, v.z);
}

describe("beforeFilm", () => {
  const skies = [-12, -6, 0, 6, 20, 50].map((altitude) => daylight(altitude).view);
  it.each(["#1e5a4e", "#cfe2e8", ...skies])("brings %s back to itself", (wanted) => {
    const shown = film(beforeFilm(wanted)).toArray();
    new Color(wanted).toArray().forEach((channel, i) => expect(shown[i]).toBeCloseTo(channel, 3));
  });

  it("brightens a sky more than a shadow", () => {
    expect(beforeFilm("#ffffff").g).toBeGreaterThan(2);
    expect(beforeFilm("#000000").g).toBeLessThan(0.01);
  });
});
