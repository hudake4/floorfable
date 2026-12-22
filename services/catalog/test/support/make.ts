import { sourceSchema } from "../../src/sources.ts";
import type { Source } from "../../src/sources.ts";
import type { RawProduct } from "../../src/types.ts";

type Json = Readonly<Record<string, unknown>>;

type PageOptions = { name?: string; price?: string; text?: string; extra?: Json; breadcrumbs?: readonly string[] };

export function makeSource(overrides: Json = {}): Source {
  return sourceSchema.parse({ id: "shop", name: "Shop", type: "shopify", baseUrl: "https://shop.test", ...overrides });
}

export function makeRaw(externalId: string, overrides: Partial<RawProduct> = {}): RawProduct {
  return {
    externalId,
    url: `https://shop.test/products/${externalId}`,
    title: `Thatcher Sofa ${externalId}`,
    brand: "Shop",
    description: '<p>A deep, comfy sofa.</p><p>Overall: 84"W x 36"D x 32"H</p>',
    productType: "Sofa",
    images: [`https://cdn.test/${externalId}.jpg`],
    variants: [
      { externalId: "v1", title: "Default Title", sku: `sku-${externalId}`, price: "1000.00", available: true },
    ],
    ...overrides,
  };
}

export function makeMany(count: number, overrides: Partial<RawProduct> = {}): RawProduct[] {
  return Array.from({ length: count }, (_, index) => makeRaw(`p${index}`, overrides));
}

export function shopifyProduct(id: number, overrides: Json = {}): Json {
  return {
    id,
    title: "Thatcher Sofa",
    handle: `thatcher-sofa-${id}`,
    body_html: "<p>A deep, comfy sofa.</p>",
    vendor: "Shop",
    product_type: "Sofa",
    variants: [{ title: "Default Title", sku: `sku-${id}`, price: "1000.00", compare_at_price: null, available: true }],
    images: [{ src: `https://cdn.test/${id}.jpg`, position: 1 }],
    ...overrides,
  };
}

export function shopifyPage(count: number): string {
  return JSON.stringify({ products: Array.from({ length: count }, (_, index) => shopifyProduct(index + 1)) });
}

export function jsonLd(node: Json): string {
  return `<script type="application/ld+json">${JSON.stringify(node)}</script>`;
}

export function productPage(options: PageOptions = {}): string {
  const { name = "Thatcher Sofa", price = "1000.00", text = "", extra = {}, breadcrumbs = ["Home", "Sofas"] } = options;
  const offer = { "@type": "Offer", price, priceCurrency: "USD", availability: "https://schema.org/InStock" };
  const product = {
    "@context": "https://schema.org",
    "@type": "Product",
    name,
    brand: { "@type": "Brand", name: "Shop" },
    description: "A deep, comfy sofa.",
    image: ["https://cdn.test/a.jpg"],
    offers: [{ ...offer, sku: "sku-1" }],
    ...extra,
  };
  const steps = [...breadcrumbs, name].map((step, index) => ({ "@type": "ListItem", position: index + 1, name: step }));
  const trail = { "@context": "https://schema.org", "@type": "BreadcrumbList", itemListElement: steps };
  return `<html><body><nav>Menu</nav>
    ${jsonLd(product)}
    ${jsonLd(trail)}
    <main><h1>${name}</h1><p>${text}</p></main></body></html>`;
}

export function sitemapOf(urls: readonly string[]): string {
  return `<urlset>${urls.map((url) => `<url><loc>${url}</loc></url>`).join("")}</urlset>`;
}
