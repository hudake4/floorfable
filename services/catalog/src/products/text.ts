import { decodeHTML } from "entities";

import { hasText } from "../has-text.ts";
import { htmlToText } from "../html-text.ts";

const MAX_DESCRIPTION_CHARS = 2000;

export function tidy(text: string | null | undefined): string {
  return decodeHTML(text ?? "")
    .replaceAll(/\s+/gu, " ")
    .trim();
}

export function orNull(text: string | null | undefined): string | null {
  return hasText(text) ? text : null;
}

export function toPlainText(text: string): string {
  return /<[a-z!/]/iu.test(text) ? htmlToText(text) : decodeHTML(text).trim();
}

export function toDescription(text: string): string | null {
  return orNull(text.replaceAll(/\s+/gu, " ").trim().slice(0, MAX_DESCRIPTION_CHARS));
}
