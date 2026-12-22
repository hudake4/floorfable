import { parseDimensions, readQuantity, type DefaultUnit } from "../dimensions.ts";
import { asArray, extractJsonLd, htmlToText } from "../html.ts";
import { hasAnyDimension, noDimensions, type Dimensions, type DimensionSource, type RawVariant } from "../types.ts";

/** What a product page says about its product, found in its schema.org markup and its text. */
export interface PageData {
  title: string | null;
  brand: string | null;
  description: string | null;
  images: string[];
  variants: RawVariant[];
  /** The category trail leading to the product, outermost first. */
  breadcrumbs: string[];
  dimensions: Partial<Dimensions> | null;
  /** Whether the page has product markup at all. Pages without it aren't products. */
  isProduct: boolean;
}

type Node = Record<string, unknown>;

const typesOf = (node: Node) => asArray(node["@type"] as string | string[] | undefined).map((t) => String(t).toLowerCase());
const isProduct = (node: Node) => typesOf(node).some((t) => t === "product" || t === "productgroup");
const text = (value: unknown): string | null => {
  if (typeof value === "string") return value.trim() || null;
  if (typeof value === "number") return String(value);
  if (value && typeof value === "object") return text((value as Node).name);
  return null;
};
const price = (value: unknown): number | string | null => (typeof value === "number" || typeof value === "string" ? value : null);

function imagesOf(value: unknown): string[] {
  return asArray(value as unknown[]).flatMap((entry) => {
    if (typeof entry === "string") return [entry];
    if (entry && typeof entry === "object") return imagesOf((entry as Node).url ?? (entry as Node).contentUrl);
    return [];
  });
}

const IN_STOCK = /instock|limitedavailability|onlineonly|presale|preorder/i;

function offersOf(node: Node, name: string | null): RawVariant[] {
  return asArray(node.offers as Node | Node[] | undefined).flatMap((offer): RawVariant[] => {
    if (!offer || typeof offer !== "object") return [];
    const availability = typeof offer.availability === "string" ? offer.availability : null;
    const available = availability === null ? null : IN_STOCK.test(availability);
    const sku = text(offer.sku) ?? text(node.sku);
    if (Array.isArray(offer.offers)) return offersOf(offer as Node, name);
    // A price range stands in as its cheapest and dearest option.
    if (offer.lowPrice !== undefined) {
      const low = price(offer.lowPrice);
      const high = price(offer.highPrice);
      return [{ title: name, sku, price: low, available }, ...(high !== null && high !== low ? [{ title: name, sku, price: high, available }] : [])];
    }
    const spec = offer.priceSpecification as Node | undefined;
    return [{ title: text(offer.name) ?? name, sku, price: price(offer.price) ?? price(spec?.price), available }];
  });
}

function dimensionsOf(node: Node, unit: DefaultUnit): Partial<Dimensions> | null {
  const found: Dimensions = {
    widthCm: readQuantity(node.width, unit),
    depthCm: readQuantity(node.depth, unit),
    heightCm: readQuantity(node.height, unit),
  };
  // Some stores put sizes in a list of named properties instead.
  for (const property of asArray(node.additionalProperty as Node | Node[] | undefined)) {
    const label = text(property?.name)?.toLowerCase();
    const size = readQuantity(property?.value, unit);
    if (size === null) continue;
    if (label === "width" || label === "length") found.widthCm ??= size;
    else if (label === "depth") found.depthCm ??= size;
    else if (label === "height") found.heightCm ??= size;
  }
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

export function readProductPage(html: string, unit: DefaultUnit = "in"): PageData {
  const nodes = extractJsonLd(html);
  const product = nodes.find(isProduct);
  if (!product) return { title: null, brand: null, description: null, images: [], variants: [], breadcrumbs: trail(nodes, null), dimensions: null, isProduct: false };

  const name = text(product.name);
  const children = asArray(product.hasVariant as Node | Node[] | undefined).filter((v): v is Node => !!v && typeof v === "object");
  const own = offersOf(product, name);
  const variants = children.length > 0 ? children.flatMap((child) => offersOf(child, text(child.name))) : own;
  const sizes = [product, ...children].map((node) => dimensionsOf(node, unit)).find(Boolean) ?? null;

  return {
    title: name,
    brand: text(product.brand),
    description: text(product.description),
    images: [...imagesOf(product.image), ...children.flatMap((c) => imagesOf(c.image))],
    variants,
    breadcrumbs: trail(nodes, product.category),
    dimensions: sizes,
    isProduct: true,
  };
}

/** Sizes for a product, from its markup if it has them and otherwise from what the page says in words. */
export function readPageSize(html: string, unit: DefaultUnit): { dimensions: Dimensions; from: DimensionSource } | null {
  const structured = readProductPage(html, unit).dimensions;
  if (structured && hasAnyDimension({ ...noDimensions(), ...structured })) return { dimensions: { ...noDimensions(), ...structured }, from: "structured" };
  const parsed = parseDimensions(htmlToText(html), unit);
  return parsed ? { dimensions: parsed, from: "page" } : null;
}
