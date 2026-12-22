import { isTag } from "domhandler";
import type { AnyNode, Element } from "domhandler";
import { parseDocument } from "htmlparser2";

import { hasText } from "./has-text.ts";
import { INVISIBLE, textOf } from "./html-text.ts";

const ELSEWHERE_TAGS = new Set(["nav", "header", "footer", "aside", "form", "dialog"]);
const WHOLE_PAGE_TAGS = new Set(["html", "body", "main"]);
const ELSEWHERE =
  /related|recommend|upsell|up-sell|cross-?sell|recently|also-?like|carousel|slider|review|testimonial|faq|question|newsletter|cart|mega-?menu|breadcrumb|cookie|popup|compare/iu;
const SIZE_REGION =
  /dimension|measurement|(?:^|[-_ ])specs?(?:$|[-_ ])|specification|product[-_]*(?:single)?[-_]*(?:description|details?|specs?)/iu;
const SIZE_HEADING =
  /^(?:(?:product|overall|general|item|the)\s+)*(?:dimensions?|measurements?|size|sizing|specifications?|specs)(?:\s*(?:&|and)\s*\w+)?\s*:?$/iu;
const MAX_REGION_CHARS = 3000;
const MAX_HEADING_CHARS = 40;
const MAX_HEADING_PARTS = 5;

export function sizeSectionText(html: string): string {
  const lines = parseDocument(html)
    .children.flatMap((node) => sectionsIn(node))
    .flatMap((section) => section.split("\n"));
  return [...new Set(lines)].filter((line) => !line.endsWith("?")).join("\n");
}

function sectionsIn(node: AnyNode): string[] {
  if (!isTag(node) || INVISIBLE.has(node.name)) {
    return [];
  }
  if (!isWholePage(node)) {
    if (isElsewhere(node)) {
      return [];
    }
    const region = readRegion(node);
    if (region !== null) {
      return [region];
    }
    if (isSizeHeading(node)) {
      return readUnderHeading(node);
    }
  }
  return node.children.flatMap((child) => sectionsIn(child));
}

function readRegion(element: Element): string | null {
  if (!SIZE_REGION.test(nameOf(element)) && element.attribs.itemprop !== "description") {
    return null;
  }
  const text = readOwnText(element);
  return hasText(text) && text.length <= MAX_REGION_CHARS ? text : null;
}

function isSizeHeading(element: Element): boolean {
  if (element.children.length > MAX_HEADING_PARTS) {
    return false;
  }
  const heading = textOf(element.children);
  return heading.length < MAX_HEADING_CHARS && SIZE_HEADING.test(heading);
}

function readUnderHeading(heading: Element): string[] {
  let around = heading.parent;
  while (around && isTag(around) && !isWholePage(around)) {
    const text = readOwnText(around);
    if (text.length > MAX_REGION_CHARS) {
      return [];
    }
    if (/\d/u.test(text)) {
      return [text];
    }
    around = around.parent;
  }
  return [];
}

function readOwnText(element: Element): string {
  return textOf([element], (inner) => inner !== element && isElsewhere(inner));
}

function nameOf({ attribs }: Element): string {
  return `${attribs.class ?? ""} ${attribs.id ?? ""}`;
}

function isElsewhere(element: Element): boolean {
  return ELSEWHERE_TAGS.has(element.name) || ELSEWHERE.test(nameOf(element));
}

function isWholePage(element: Element): boolean {
  return WHOLE_PAGE_TAGS.has(element.name);
}
