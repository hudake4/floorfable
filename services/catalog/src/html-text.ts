import { hasChildren, isTag, isText } from "domhandler";
import type { AnyNode, Element } from "domhandler";
import { parseDocument } from "htmlparser2";

type Skip = (element: Element) => boolean;

export const INVISIBLE = new Set([
  "script",
  "style",
  "noscript",
  "template",
  "svg",
  "head",
  "iframe",
  "select",
  "button",
]);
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

export function htmlToText(html: string): string {
  return textOf(parseDocument(html).children);
}

export function textOf(nodes: readonly AnyNode[], skip: Skip = () => false): string {
  return rawText(nodes, skip)
    .replaceAll(/[^\S\n]+/gu, " ")
    .replaceAll(/ ?\n[ \n]*/gu, "\n")
    .trim();
}

function rawText(nodes: readonly AnyNode[], skip: Skip): string {
  return nodes.map((node) => rawTextOfNode(node, skip)).join("");
}

function rawTextOfNode(node: AnyNode, skip: Skip): string {
  if (isText(node)) {
    return node.data;
  }
  if (!hasChildren(node)) {
    return "";
  }
  if (!isTag(node)) {
    return rawText(node.children, skip);
  }
  if (INVISIBLE.has(node.name) || skip(node)) {
    return "";
  }
  const inside = rawText(node.children, skip);
  if (BLOCK.has(node.name)) {
    return `\n${inside}\n`;
  }
  return node.name === "td" || node.name === "th" ? `${inside} ` : inside;
}
