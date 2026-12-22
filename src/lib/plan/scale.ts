import type { Scale } from "./model.ts";
import { hasFiniteEnds, pixelLength } from "./pixels.ts";
import type { RawPlan } from "./schema.ts";

type Span = { ratio: number; pixels: number };
type ScaleReading = { scale: Scale; warnings: string[] };

const SHORTEST_SPAN_PIXELS = 10;
const FALLBACK_WIDTH_METERS = 12;
const RATIO_TOLERANCE = 0.15;
const SMALLEST_AGREEING_SHARE = 0.6;

export function findScale(raw: RawPlan, pixelWidth: number): ScaleReading {
  const spans = printedSpans(raw);
  return spans.length > 0 ? measuredScale(spans) : estimatedScale(raw, pixelWidth);
}

function printedSpans(raw: RawPlan): Span[] {
  return raw.dimensions
    .filter((dimension) => dimension.meters > 0 && hasFiniteEnds(dimension))
    .map((dimension) => ({ ratio: dimension.meters / pixelLength(dimension), pixels: pixelLength(dimension) }))
    .filter(({ pixels }) => pixels > SHORTEST_SPAN_PIXELS)
    .toSorted((first, second) => first.ratio - second.ratio);
}

function measuredScale(spans: Span[]): ScaleReading {
  const longest = Math.max(...spans.map(({ pixels }) => pixels));
  const overallSpans = spans.filter(({ pixels }) => pixels >= longest / 2);
  const middle = weightedMedianRatio(overallSpans);
  const agreeing = spans.filter(({ ratio }) => Math.abs(ratio / middle - 1) < RATIO_TOLERANCE);
  const isContradictory = totalPixels(agreeing) / totalPixels(spans) < SMALLEST_AGREEING_SHARE;
  return {
    scale: { metersPerPixel: middle, source: "measured" },
    warnings: isContradictory ? ["The printed measurements don't agree with each other, so sizes may be off."] : [],
  };
}

function estimatedScale(raw: RawPlan, pixelWidth: number): ScaleReading {
  const guess = raw.estimated_width_meters ?? 0;
  const width = guess > 0 ? guess : FALLBACK_WIDTH_METERS;
  return {
    scale: { metersPerPixel: width / Math.max(pixelWidth, 1), source: "estimated" },
    warnings: ["No measurements were found on the plan, so sizes are a guess."],
  };
}

function weightedMedianRatio(spans: Span[]): number {
  const half = totalPixels(spans) / 2;
  let passed = 0;
  let median = 0;
  for (const { ratio, pixels } of spans) {
    passed += pixels;
    median = ratio;
    if (passed >= half) {
      break;
    }
  }
  return median;
}

function totalPixels(spans: Span[]): number {
  return spans.reduce((sum, { pixels }) => sum + pixels, 0);
}
