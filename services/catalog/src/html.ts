import { hasChildren, isTag, isText } from "domhandler";
import type { AnyNode, Element } from "domhandler";
import { decodeHTML } from "entities";
import { parseDocument } from "htmlparser2";

/** Helpers for the HTML and XML that stores serve. */

export const decodeEntities = (text: string) => decodeHTML(text);

const INVISIBLE = new Set(["script", "style", "noscript", "template", "svg", "head", "iframe", "select", "button"]);
const BLOCK = new Set([
  "p",
  "li",
  "tr",
  "div",
  "h1",
  "h2",
  "h3",
  "h4",
  "h5",
  "h6",
  "ul",
  "ol",
  "table",
  "section",
  "dd",
  "dt",
  "br",
  "article",
  "summary",
  "details",
  "main",
]);

function textOf(nodes: AnyNode[], skip: (element: Element) => boolean = () => false): string {
  const parts: string[] = [];
  const visit = (node: AnyNode) => {
    if (isText(node)) {
      parts.push(node.data);
    } else if (isTag(node)) {
      if (INVISIBLE.has(node.name) || skip(node)) {
        return;
      }
      const block = BLOCK.has(node.name);
      if (block) {
        parts.push("\n");
      }
      node.children.forEach(visit);
      if (block) {
        parts.push("\n");
      } else if (node.name === "td" || node.name === "th") {
        parts.push(" ");
      }
    } else if (hasChildren(node)) {
      node.children.forEach(visit);
    }
  };
  nodes.forEach(visit);
  return parts
    .join("")
    .replaceAll(/[^\S\n]+/g, " ")
    .replaceAll(/ ?\n[ \n]*/g, "\n")
    .trim();
}

/** Turns HTML into plain text, keeping line breaks where the page had paragraphs, list items and rows. */
export const htmlToText = (html: string) => textOf(parseDocument(html).children);

/** Parts of a page that talk about other products, or about products in general. */
const ELSEWHERE_TAGS = new Set(["nav", "header", "footer", "aside", "form", "dialog"]);
const ELSEWHERE =
  /related|recommend|upsell|up-sell|cross-?sell|recently|also-?like|carousel|slider|review|testimonial|faq|question|newsletter|cart|mega-?menu|breadcrumb|cookie|popup|compare/i;
const SIZE_REGION =
  /dimension|measurement|(^|[-_ ])specs?($|[-_ ])|specification|product[-_]*(single)?[-_]*(description|details?|specs?)/i;
const SIZE_HEADING =
  /^(?:(?:product|overall|general|item|the)\s+)*(?:dimensions?|measurements?|size|sizing|specifications?|specs)(?:\s*(?:&|and)\s*\w+)?\s*:?$/i;
const MAX_REGION_CHARS = 3000;

const nameOf = (element: Element) => `${element.attribs.class ?? ""} ${element.attribs.id ?? ""}`;
const isElsewhere = (element: Element) => ELSEWHERE_TAGS.has(element.name) || ELSEWHERE.test(nameOf(element));
/** A whole page is sometimes called "cart-drawer-enabled" or "product-description-page". That says nothing about its parts. */
const isWholePage = (element: Element) => element.name === "html" || element.name === "body" || element.name === "main";

/**
 * The text of the parts of a product page that give this product's size: whatever the store marks up as its
 * dimensions or description, and whatever sits under a "Dimensions" heading. The rest of the page is left out,
 * since it is full of numbers about other products, the room you need, and the layout itself.
 */
export function sizeSectionText(html: string): string {
  const found = new Set<string>();
  const read = (element: Element) => textOf([element], (e) => e !== element && isElsewhere(e));

  const visit = (node: AnyNode) => {
    if (!isTag(node) || INVISIBLE.has(node.name)) {
      return;
    }
    if (!isWholePage(node)) {
      if (isElsewhere(node)) {
        return;
      }
      if (SIZE_REGION.test(nameOf(node)) || node.attribs.itemprop === "description") {
        const text = read(node);
        if (text && text.length <= MAX_REGION_CHARS) {
          return void found.add(text);
        }
      }
      if (node.children.length <= 5) {
        const heading = textOf(node.children);
        if (heading.length < 40 && SIZE_HEADING.test(heading)) {
          return addSection(node);
        }
      }
    }
    node.children.forEach(visit);
  };
  /** The heading's own wrapper may hold only the heading, so climb until there is a number under it. */
  const addSection = (heading: Element) => {
    for (let around = heading.parent; around && isTag(around) && !isWholePage(around); around = around.parent) {
      const text = read(around);
      if (text.length > MAX_REGION_CHARS) {
        return;
      }
      if (/\d/.test(text)) {
        return void found.add(text);
      }
    }
  };
  parseDocument(html).children.forEach(visit);

  // Questions slip into descriptions too. A line that asks something is never a size.
  return [...new Set([...found].join("\n").split("\n"))].filter((line) => !line.endsWith("?")).join("\n");
}

/** Every `<script type="application/ld+json">` block that parses, flattened so `@graph` entries stand alone. */
export function extractJsonLd(html: string): Record<string, unknown>[] {
  const found: Record<string, unknown>[] = [];
  const visit = (value: unknown) => {
    if (Array.isArray(value)) {
      value.forEach(visit);
      return;
    }
    if (!value || typeof value !== "object") {
      return;
    }
    const node = value as Record<string, unknown>;
    if (Array.isArray(node["@graph"])) {
      visit(node["@graph"]);
    }
    found.push(node);
  };
  for (const block of html.matchAll(
    /<script\b[^>]*type\s*=\s*["']?application\/ld\+json["']?[^>]*>([\s\S]*?)<\/script\s*>/gi,
  )) {
    try {
      // Some stores wrap the JSON in a CDATA section or leave stray control characters in it.
      visit(JSON.parse(block[1]!.replaceAll(/^\s*<!\[CDATA\[|\]\]>\s*$/g, "").replaceAll(/[\u0000-\u001F]+/g, " ")));
    } catch {
      // A broken block is that store's problem; the rest of the page may still be fine.
    }
  }
  return found;
}

/** The address in every `<loc>` of a sitemap, and what kind of file it is, if it is a sitemap at all. */
export function readSitemap(xml: string): { urls: string[]; isIndex: boolean; isSitemap: boolean } {
  const urls = [...xml.matchAll(/<loc>\s*(?:<!\[CDATA\[)?\s*([^<\]]+?)\s*(?:\]\]>)?\s*<\/loc>/gi)].map((m) =>
    decodeEntities(m[1]!),
  );
  return { urls, isIndex: /<sitemapindex\b/i.test(xml), isSitemap: /<(sitemapindex|urlset)\b/i.test(xml) };
}

export const asArray = <T>(value: T | T[] | null | undefined): T[] =>
  value == null ? [] : Array.isArray(value) ? value : [value];
