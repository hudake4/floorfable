import { readQuantity } from "../dimensions.ts";
import type { DefaultUnit, Shape } from "../dimensions.ts";
import { asArray, extractJsonLd, sizeSectionText } from "../html.ts";
import { hasAnyDimension } from "../types.ts";
import type { Dimensions, RawVariant } from "../types.ts";

/** What a product page says about its product, found in its schema.org markup and its own size section. */
export type PageData = {
  title: string | null;
  brand: string | null;
  description: string | null;
  images: string[];
  variants: RawVariant[];
  /** The category trail leading to the product, outermost first. */
  breadcrumbs: string[];
  /** A size stated for the product as a whole. Sizes stated for one option are on that option. */
  dimensions: Dimensions | null;
  sizeText: string;
  /** Whether the page has product markup at all. Pages without it aren't products. */
  isProduct: boolean;
};

type Node = Record<string, unknown>;

const typesOf = (node: Node) =>
  asArray(node["@type"] as string | string[] | undefined).map((t) => String(t).toLowerCase());
const isProduct = (node: Node) => typesOf(node).some((t) => t === "product" || t === "productgroup");
const text = (value: unknown): string | null => {
  if (typeof value === "string") {
    return value.trim() || null;
  }
  if (typeof value === "number") {
    return String(value);
  }
  if (value && typeof value === "object") {
    return text((value as Node).name);
  }
  return null;
};
const price = (value: unknown): number | string | null =>
  typeof value === "number" || typeof value === "string" ? value : null;

function imagesOf(value: unknown): string[] {
  return asArray(value as unknown[]).flatMap((entry) => {
    if (typeof entry === "string") {
      return [entry];
    }
    if (entry && typeof entry === "object") {
      return imagesOf((entry as Node).url ?? (entry as Node).contentUrl);
    }
    return [];
  });
}

const IN_STOCK = /instock|limitedavailability|onlineonly|presale|preorder/i;

/** Shopify's offers link to `?variant=123`, which is the option's id in its product list. */
function variantId(...urls: unknown[]): string | null {
  for (const url of urls) {
    const id = typeof url === "string" ? /[?&]variant=(\w+)/.exec(url)?.[1] : null;
    if (id) {
      return id;
    }
  }
  return null;
}

function offersOf(node: Node, name: string | null, dimensions: Dimensions | null): RawVariant[] {
  return asArray(node.offers as Node | Node[] | undefined).flatMap((offer): RawVariant[] => {
    if (!offer || typeof offer !== "object") {
      return [];
    }
    if (Array.isArray(offer.offers)) {
      return offersOf(offer, name, dimensions);
    }
    const spec = asArray(offer.priceSpecification as Node | Node[] | undefined)[0];
    const availability = typeof offer.availability === "string" ? offer.availability : null;
    return [
      {
        externalId: variantId(offer.url, node.url, offer["@id"], node["@id"]),
        title: text(offer.name) ?? name,
        sku: text(offer.sku) ?? text(node.sku),
        // A price range covers options we can't tell apart. Its low end is a price you can pay for one of them.
        price: price(offer.price) ?? price(spec?.price) ?? price(offer.lowPrice),
        currency: text(offer.priceCurrency) ?? text(spec?.priceCurrency),
        available: availability === null ? null : IN_STOCK.test(availability),
        dimensions,
      },
    ];
  });
}

function dimensionsOf(node: Node, unit: DefaultUnit, shape: Shape): Dimensions | null {
  const named = new Map<string, number>();
  const least: Record<string, number | undefined> = { height: shape.minHeightCm, depth: shape.minDepthCm };
  const add = (label: string | undefined, value: unknown) => {
    const size = label ? readQuantity(value, unit, least[label]) : null;
    if (size !== null && !named.has(label!)) {
      named.set(label!, size);
    }
  };
  for (const label of ["width", "depth", "height", "length"]) {
    add(label, node[label]);
  }
  // Some stores put sizes in a list of named properties instead.
  for (const property of asArray(node.additionalProperty as Node | Node[] | undefined)) {
    add(
      text(property?.name)
        ?.toLowerCase()
        .replace(/^overall /, ""),
      property?.value,
    );
  }

  const [width, depth, height, length] = ["width", "depth", "height", "length"].map(
    (label) => named.get(label) ?? null,
  ) as [number | null, number | null, number | null, number | null];
  const found: Dimensions = shape.lengthwise
    ? { widthCm: width, depthCm: length ?? depth, heightCm: height }
    : { widthCm: width ?? length, depthCm: depth ?? (width === null ? null : length), heightCm: height };
  return hasAnyDimension(found) ? found : null;
}

function trail(nodes: Node[], category: unknown): string[] {
  const list = nodes.find((n) => typesOf(n).includes("breadcrumblist"));
  const names = asArray(list?.itemListElement as Node | Node[] | undefined)
    .sort((a, b) => Number(a?.position ?? 0) - Number(b?.position ?? 0))
    .map((entry) => text(entry?.name) ?? text((entry?.item as Node | undefined)?.name))
    .filter((name): name is string => name !== null);
  // The last entry is the product itself.
  const crumbs = names.slice(0, -1);
  const own = text(category);
  return own ? [...crumbs, ...own.split(/\s*[>/]\s*/)] : crumbs;
}

export function readProductPage(html: string, unit: DefaultUnit = "in", shape: Shape = {}): PageData {
  const nodes = extractJsonLd(html);
  const sizeText = sizeSectionText(html);
  // A page can carry markup for the products it recommends as well. Its own comes first.
  const product = nodes.find(isProduct);
  if (!product) {
    return {
      title: null,
      brand: null,
      description: null,
      images: [],
      variants: [],
      breadcrumbs: trail(nodes, null),
      dimensions: null,
      sizeText,
      isProduct: false,
    };
  }

  const name = text(product.name);
  const children = asArray(product.hasVariant as Node | Node[] | undefined).filter(
    (v): v is Node => Boolean(v) && typeof v === "object",
  );
  return {
    title: name,
    brand: text(product.brand),
    description: text(product.description),
    images: [...imagesOf(product.image), ...children.flatMap((c) => imagesOf(c.image))],
    variants:
      children.length > 0
        ? children.flatMap((child) => offersOf(child, text(child.name), dimensionsOf(child, unit, shape)))
        : offersOf(product, name, null),
    breadcrumbs: trail(nodes, product.category),
    dimensions: dimensionsOf(product, unit, shape),
    sizeText,
    isProduct: true,
  };
}
