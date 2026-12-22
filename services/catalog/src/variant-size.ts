import { loneMeasure, parseDimensions } from "./dimensions.ts";
import type { DefaultUnit, Shape } from "./dimensions.ts";
import { hasAnyDimension, isComplete, mergeDimensions, noDimensions } from "./types.ts";
import type { Dimensions, DimensionSource } from "./types.ts";

/**
 * Works out the size of each option a product comes in. A sofa sold at 72" and 88" is two different objects in a
 * room, so a size only counts for an option when it is about that option, or when every option shares it.
 */

const NAMED = String.raw`\b(?:cal(?:ifornia)?\.? king|super king|king|queen|full|double|twin xl|twin|single)\b`;
const MEASURED = String.raw`\d+(?:\.\d+)?\s*(?:"|”|″|'|′|’|in\b|inch(?:es)?\b|cm\b|ft\b)`;
const SIZE = new RegExp(`${NAMED}|${MEASURED}`, "gi");
/** How far past the mention of a size its measurements can be. */
const SLICE = 400;

const canonical = (token: string) =>
  token
    .toLowerCase()
    .replaceAll(/[”″]|\s*in(?:ch(?:es)?)?$/g, '"')
    .replaceAll(/[′’]/g, "'")
    .replace(/^cal\.? /, "california ")
    .replaceAll(/(\d)\s+/g, "$1");

type OptionSize = {
  tokens: string[];
  /** The option's name with its size taken out, to tell "Sofa 72, Sofa 88" from "Sofa 72, Ottoman 30". */
  piece: string;
};

function readOption(title: string | null): OptionSize {
  for (const part of (title ?? "").split(" / ")) {
    const tokens = [...part.matchAll(SIZE)].map((m) => canonical(m[0]));
    if (tokens.length > 0) {
      return {
        tokens,
        piece: part
          .replace(SIZE, "")
          .replace(/[^a-z]+/gi, " ")
          .trim()
          .toLowerCase(),
      };
    }
  }
  return { tokens: [], piece: "" };
}

/** The bits of a text that follow a mention of each size, up to the next size mentioned. */
function slicesFor(text: string, known: Set<string>): Map<string, string> {
  const marks = [...text.matchAll(SIZE)]
    .map((m) => ({ token: canonical(m[0]), at: m.index }))
    .filter((m) => known.has(m.token));
  const slices = new Map<string, string>();
  marks.forEach(({ token, at }, i) => {
    const slice = text.slice(at, Math.min(marks[i + 1]?.at ?? Infinity, at + SLICE));
    slices.set(token, `${slices.get(token) ?? ""}\n${slice}`);
  });
  return slices;
}

export type SizedOption = {
  title: string | null;
  /** A size the store states for exactly this option. */
  stated?: Dimensions | null;
};

export type SizeContext = {
  text: string;
  textSource: "description" | "page";
  /** A size the store's markup states for the product as a whole. */
  productSize?: Dimensions | null;
  unit: DefaultUnit;
  shape: Shape;
};

export type OptionSized = {
  dimensions: Dimensions;
  source: DimensionSource | null;
};

export function sizeOptions(
  options: SizedOption[],
  { text, textSource, productSize, unit, shape }: SizeContext,
): OptionSized[] {
  const read = options.map((option) => readOption(option.title));
  const several = new Set(read.map((r) => r.tokens.join("x"))).size > 1;
  const differentPieces = several && new Set(read.map((r) => r.piece)).size > 1;
  const slices = several ? slicesFor(text, new Set(read.flatMap((r) => r.tokens))) : new Map<string, string>();
  const whole = mergeDimensions(productSize, parseDimensions(text, unit, shape));

  return options.map((option, i) => {
    const { tokens } = read[i]!;
    const stated = option.stated && hasAnyDimension(option.stated) ? option.stated : null;
    const inName = option.title ? parseDimensions(option.title, unit, shape) : null;
    const lone = option.title && !shape.lengthwise ? loneMeasure(option.title) : null;
    const byName = mergeDimensions(inName, lone === null ? null : { ...noDimensions(), widthCm: lone });

    let dimensions: Dimensions;
    // An option's own name is the last word when options differ, but only a hint when there is just one size.
    if (several) {
      const slice = tokens.length === 1 ? slices.get(tokens[0]!) : undefined;
      const about = slice ? parseDimensions(slice, unit, shape) : null;
      // Options of different lengths can still share a height, and a sofa stays as deep as it gets longer.
      const shared = differentPieces
        ? null
        : { widthCm: null, depthCm: shape.lengthwise ? null : whole.depthCm, heightCm: whole.heightCm };
      dimensions = mergeDimensions(stated, byName, about, shared);
    } else {
      dimensions = mergeDimensions(stated, inName, whole, byName);
    }

    let source: DimensionSource | null = null;
    if (hasAnyDimension(dimensions)) {
      if (stated && isComplete(stated)) {
        source = "structured";
      } else if (inName && isComplete(inName)) {
        source = "option";
      } else if (!several && productSize && isComplete(productSize)) {
        source = "structured";
      } else {
        source = textSource;
      }
    }
    return { dimensions, source };
  });
}
