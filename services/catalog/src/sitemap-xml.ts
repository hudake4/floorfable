import { decodeHTML } from "entities";

import { itemAt } from "./item-at.ts";

export type SitemapFile = { urls: string[]; isIndex: boolean; isSitemap: boolean };

const LOCATION = /<loc>\s*(?:<!\[CDATA\[)?\s*(?<address>[^<\]]+?)\s*(?:\]\]>)?\s*<\/loc>/giu;

export function readSitemap(xml: string): SitemapFile {
  return {
    urls: [...xml.matchAll(LOCATION)].map((match) => decodeHTML(itemAt(match, 1))),
    isIndex: /<sitemapindex\b/iu.test(xml),
    isSitemap: /<(?:sitemapindex|urlset)\b/iu.test(xml),
  };
}
