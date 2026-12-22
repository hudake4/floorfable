import { describe, expect, it } from "vitest";

import { loneMeasure, parseDimensions, readQuantity } from "./dimensions.ts";
import type { Shape } from "./dimensions.ts";

const size = (text: string, unit?: "in" | "cm", shape?: Shape) => {
  const d = parseDimensions(text, unit, shape);
  return d && [d.widthCm, d.depthCm, d.heightCm];
};

describe("parseDimensions", () => {
  it("reads width, depth and height written with letters after the numbers", () => {
    expect(size('Overall: 84"W x 36"D x 32"H')).toEqual([213.4, 91.4, 81.3]);
    expect(size("84 in W x 36 in D x 32 in H")).toEqual([213.4, 91.4, 81.3]);
    expect(size('84" wide x 36" deep x 32" high')).toEqual([213.4, 91.4, 81.3]);
  });

  it("reads letters before the numbers", () => {
    expect(size('W 84" x D 36" x H 32"')).toEqual([213.4, 91.4, 81.3]);
  });

  it("reads a unit written once at the end", () => {
    expect(size("Dimensions: 213 x 91 x 81 cm")).toEqual([213, 91, 81]);
    expect(size("84 x 36 x 32 inches")).toEqual([213.4, 91.4, 81.3]);
    expect(size("2130 x 910 x 810 mm")).toEqual([213, 91, 81]);
  });

  it("reads fractions and decimals", () => {
    expect(size('84 1/2" W x 36.5" D x 32½" H')).toEqual([214.6, 92.7, 82.6]);
  });

  it("treats a length as the width, and the width beside it as the depth", () => {
    expect(size('84"L x 36"W x 32"H')).toEqual([213.4, 91.4, 81.3]);
    expect(size("Length: 80 in, Width: 60 in, Height: 40 in")).toEqual([203.2, 152.4, 101.6]);
  });

  it("reads labelled lines", () => {
    expect(size('Overall Width: 84"\nOverall Depth: 36"\nOverall Height: 32"')).toEqual([213.4, 91.4, 81.3]);
    expect(size("Width 84 cm Depth 36 cm Height 32 cm")).toEqual([84, 36, 32]);
  });

  it("reads a size in a table once the markup is turned into text", () => {
    expect(size('Width 84" Depth 36"')).toEqual([213.4, 91.4, null]);
  });

  it("makes round things as wide as they are deep", () => {
    expect(size('Diameter: 36" Height: 18"')).toEqual([91.4, 91.4, 45.7]);
    expect(size('36"Dia x 18"H')).toEqual([91.4, 91.4, 45.7]);
  });

  it("calls the longer side of two bare numbers the width", () => {
    expect(size("Rug 5 x 8 ft")).toEqual([243.8, 152.4, null]);
    expect(size('30" x 60"')).toEqual([152.4, 76.2, null]);
  });

  it("falls back on the unit it was told to expect", () => {
    expect(size("Width: 84 Depth: 36")).toEqual([213.4, 91.4, null]);
    expect(size("Width: 84 Depth: 36", "cm")).toEqual([84, 36, null]);
  });

  it("reads the real description from a store page", () => {
    const text =
      'Back Height: 30" Seat Height: 19" Seat Depth: 26" Depth: 41" Length: Select from 64", 78" or 88" DIMENSIONS PDF';
    // The length is a choice of three, the seat sizes are parts, and the back height is how tall the sofa stands.
    expect(size(text)).toEqual([null, 104.1, 76.2]);
  });

  it("leaves out the size of a part", () => {
    expect(size('Seat Depth: 26" Seat Height: 19" Arm Height: 26"')).toBeNull();
    expect(size('Seat: 21" x 24" x 18"')).toBeNull();
    expect(size('Box dimensions: 90" x 40" x 36"')).toBeNull();
    expect(size('Mattress size: 60" x 80"')).toBeNull();
    expect(size('Drawer Depth: 14"')).toBeNull();
    expect(size('Shipping weight: 80 lbs, Package Height: 24"')).toBeNull();
  });

  it("gives no size when a page lists several that disagree", () => {
    expect(size('Sofa: 84"W x 38"D x 34"H. Loveseat: 62"W x 38"D x 34"H.')).toEqual([null, 96.5, 86.4]);
    expect(size('Width: 84" ... Width: 62"')).toBeNull();
  });

  it("accepts a size repeated on the same page", () => {
    expect(size('Depth: 41" ... and again Depth: 41"')).toEqual([null, 104.1, null]);
  });

  it("skips ranges and anything that can't be a piece of furniture", () => {
    expect(size('Height: 28" - 48" adjustable')).toBeNull();
    expect(size("Height: 2 in")).toBeNull();
    expect(size("Width: 9000 cm")).toBeNull();
  });

  it("ignores prose and numbers that aren't sizes", () => {
    expect(size("A rich depth that brings layered character. Ships in 8-10 weeks.")).toBeNull();
    expect(size("Pair it with 2 x 4 studs")).toBeNull();
    expect(size("")).toBeNull();
  });

  it("never takes page layout for a size", () => {
    expect(size("width: 100%; height: 100%")).toBeNull();
    expect(size("width:40px;height:60px")).toBeNull();
    expect(size("width: 50vw; height: 20rem; max-width: 100 %")).toBeNull();
    expect(size("100% x 100%")).toBeNull();
  });

  it("believes a unit given in the label", () => {
    expect(size("Width (cm): 200 Depth (cm): 90 Height (cm): 80")).toEqual([200, 90, 80]);
    expect(size("Dimensions (cm): 200 x 90 x 80")).toEqual([200, 90, 80]);
    expect(size("Dimensions (H x W x D): 32 x 84 x 36 in")).toEqual([213.4, 91.4, 81.3]);
    expect(size("Width (in): 84", "cm")).toEqual([213.4, null, null]);
  });

  it("reads feet and inches as one length", () => {
    expect(size("8'10\" x 11'10\"")).toEqual([360.7, 269.2, null]);
    expect(size("8′ 10″ × 11′ 10″")).toEqual([360.7, 269.2, null]);
    expect(size("2'7\" x 8'")).toEqual([243.8, 78.7, null]);
    expect(size("5 ft 3 in x 7 ft")).toEqual([213.4, 160, null]);
  });

  it("measures a bed the same way however its size is written", () => {
    const bed: Shape = { lengthwise: true };
    const queen = [160, 215.9, 114.3];
    for (const text of [
      '63"W x 85"L x 45"H',
      '85"L x 63"W x 45"H',
      'Width: 63" Length: 85" Height: 45"',
      '63"W x 85"D x 45"H',
      "63 x 85 x 45 in",
      "85 x 63 x 45 in",
      '63" wide, 85" long and 45" tall',
    ]) {
      expect(size(text, "in", bed), text).toEqual(queen);
    }
  });

  it("reads sizes written as prose", () => {
    expect(size('The console is 70" wide, 17" deep, and 20" tall, with an 8" interior shelf height')).toEqual([
      177.8, 43.2, 50.8,
    ]);
    expect(size('Fits a room at least 90" wide')).toBeNull();
  });

  it("doesn't let a loose line settle full sizes that disagree", () => {
    expect(size('Overall 90" W x 36" D x 27" H\nOverall 96" W x 62" D x 27" H\nChaise Length 51.5"')).toEqual([
      null,
      null,
      68.6,
    ]);
  });

  it("believes a thin rug and a shallow mirror, but nothing else that flat", () => {
    expect(size("8' x 10' x 0.5\"")).toEqual([243.8, 304.8, null]);
    expect(size("8' x 10' x 0.5\"", "in", { minHeightCm: 0.2 })).toEqual([243.8, 304.8, 1.3]);
    expect(size('Width: 30" Depth: 1.5" Height: 40"', "in", { minDepthCm: 0.5 })).toEqual([76.2, 3.8, 101.6]);
  });
});

describe("loneMeasure", () => {
  it("reads the one length in an option's name, unless it is about a part", () => {
    expect(loneMeasure('Sofa 88"')).toBe(223.5);
    expect(loneMeasure('60" Width / Driftwood Maple')).toBe(152.4);
    expect(loneMeasure('Chaise Sectional / 76" Armless')).toBeNull();
    expect(loneMeasure('26" x 22"')).toBeNull();
    expect(loneMeasure("Queen")).toBeNull();
  });
});

describe("readQuantity", () => {
  it("reads schema.org quantities", () => {
    expect(readQuantity({ "@type": "QuantitativeValue", value: 84, unitCode: "INH" })).toBe(213.4);
    expect(readQuantity({ value: "84", unitText: "cm" })).toBe(84);
    expect(readQuantity({ value: 2.1, unitCode: "MTR" })).toBe(210);
    expect(readQuantity("84 in")).toBe(213.4);
    expect(readQuantity("90 cm")).toBe(90);
    expect(readQuantity(84, "cm")).toBe(84);
  });

  it("rejects what isn't a size", () => {
    expect(readQuantity(null)).toBeNull();
    expect(readQuantity("wide")).toBeNull();
    expect(readQuantity({ value: -3, unitCode: "INH" })).toBeNull();
    expect(readQuantity(0)).toBeNull();
  });
});
