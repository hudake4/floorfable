import { describe, expect, it } from "vitest";

import skyFile from "../../public/sky/sky.json";
import { readSkyData, SKY_CHANNELS, SKY_COLUMNS, SKY_ROWS } from "./sky-data.ts";

describe("readSkyData", () => {
  it("unpacks the committed file", () => {
    const { scattering, sunlight } = readSkyData(skyFile);

    expect(scattering).toHaveLength(SKY_COLUMNS * SKY_ROWS * SKY_CHANNELS);
    expect(sunlight).toHaveLength(SKY_COLUMNS * SKY_CHANNELS);
  });

  it("turns down data that's cut short", () => {
    expect(() => readSkyData({ scattering: "AAAA", sunlight: "AAAA" })).toThrow("incomplete");
  });

  it.each([
    ["a sunlight number has changed", { ...skyFile, sunlight: skyFile.sunlight.replace("hzvz", "h3vz") }],
    ["the scattering is all zeros", { ...skyFile, scattering: zerosLike(skyFile.scattering) }],
    ["the sunlight is all zeros", { ...skyFile, sunlight: zerosLike(skyFile.sunlight) }],
  ])("turns down data of the right size when %s", (_reason, damaged) => {
    expect(() => readSkyData(damaged)).toThrow("damaged");
  });
});

function zerosLike(packed: string): string {
  return Buffer.alloc(Buffer.from(packed, "base64").length).toString("base64");
}
