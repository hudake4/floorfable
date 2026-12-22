import type { JsonNode } from "../json-ld.ts";
import type { Dimensions } from "../size.ts";
import type { RawVariant } from "../types.ts";
import { nodesOf, textIn } from "./page-nodes.ts";

type Offered = { name: string | null; dimensions: Dimensions | null };

const IN_STOCK = /instock|limitedavailability|onlineonly|presale|preorder/iu;

export function offersOf(node: JsonNode, offered: Offered): RawVariant[] {
  return nodesOf(node.offers).flatMap((offer) =>
    Array.isArray(offer.offers) ? offersOf(offer, offered) : [readOffer(offer, node, offered)],
  );
}

function readOffer(offer: JsonNode, node: JsonNode, { name, dimensions }: Offered): RawVariant {
  const [spec = {}] = nodesOf(offer.priceSpecification);
  return {
    externalId: variantId([offer.url, node.url, offer["@id"], node["@id"]]),
    title: textIn(offer.name) ?? name,
    sku: textIn(offer.sku) ?? textIn(node.sku),
    price: priceIn(offer.price) ?? priceIn(spec.price) ?? priceIn(offer.lowPrice),
    currency: textIn(offer.priceCurrency) ?? textIn(spec.priceCurrency),
    available: typeof offer.availability === "string" ? IN_STOCK.test(offer.availability) : null,
    dimensions,
  };
}

function priceIn(value: unknown): number | string | null {
  return typeof value === "number" || typeof value === "string" ? value : null;
}

function variantId(urls: readonly unknown[]): string | null {
  for (const url of urls) {
    const id = typeof url === "string" ? /[?&]variant=(?<id>\w+)/u.exec(url)?.groups?.id : undefined;
    if (id !== undefined) {
      return id;
    }
  }
  return null;
}
