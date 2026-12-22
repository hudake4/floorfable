/** Small, forgiving helpers for the HTML and XML that stores serve. None of it needs a full parser. */

const NAMED: Record<string, string> = {
  amp: "&",
  lt: "<",
  gt: ">",
  quot: '"',
  apos: "'",
  nbsp: " ",
  times: "×",
  frac12: "½",
  frac14: "¼",
  frac34: "¾",
  rsquo: "’",
  lsquo: "‘",
  rdquo: "”",
  ldquo: "“",
  prime: "′",
  Prime: "″",
  ndash: "–",
  mdash: "—",
  deg: "°",
};

export function decodeEntities(text: string): string {
  return text.replace(/&(#x[0-9a-f]+|#\d+|[a-z][a-z0-9]*);/gi, (whole, body: string) => {
    if (body[0] === "#") {
      const code = body[1]!.toLowerCase() === "x" ? parseInt(body.slice(2), 16) : parseInt(body.slice(1), 10);
      return Number.isFinite(code) && code > 0 && code <= 0x10ffff ? String.fromCodePoint(code) : whole;
    }
    return NAMED[body] ?? whole;
  });
}

/** Turns HTML into plain text, keeping line breaks where the page had paragraphs, list items and rows. */
export function htmlToText(html: string): string {
  return decodeEntities(
    html
      .replace(/<(script|style|noscript|template|svg)\b[\s\S]*?<\/\1\s*>/gi, " ")
      .replace(/<!--[\s\S]*?-->/g, " ")
      .replace(/<\/(p|li|tr|div|h[1-6]|ul|ol|table|section|dd|dt)\s*>|<br\s*\/?>/gi, "\n")
      .replace(/<\/(td|th)\s*>/gi, " ")
      .replace(/<[^>]*>/g, " "),
  )
    .replace(/[ \t   ]+/g, " ")
    .replace(/ ?\n ?/g, "\n")
    .replace(/\n{2,}/g, "\n")
    .trim();
}

/** Every `<script type="application/ld+json">` block that parses, flattened so `@graph` entries stand alone. */
export function extractJsonLd(html: string): Record<string, unknown>[] {
  const found: Record<string, unknown>[] = [];
  const visit = (value: unknown) => {
    if (Array.isArray(value)) return value.forEach(visit);
    if (!value || typeof value !== "object") return;
    const node = value as Record<string, unknown>;
    if (Array.isArray(node["@graph"])) visit(node["@graph"]);
    found.push(node);
  };
  for (const block of html.matchAll(/<script\b[^>]*type\s*=\s*["']?application\/ld\+json["']?[^>]*>([\s\S]*?)<\/script\s*>/gi)) {
    try {
      // Some stores wrap the JSON in a CDATA section or leave stray control characters in it.
      visit(JSON.parse(block[1]!.replace(/^\s*<!\[CDATA\[|\]\]>\s*$/g, "").replace(/[\u0000-\u001f]+/g, " ")));
    } catch {
      // A broken block is that store's problem; the rest of the page may still be fine.
    }
  }
  return found;
}

/** The text of every `<loc>` in a sitemap, along with whether the file is an index of other sitemaps. */
export function readSitemap(xml: string): { urls: string[]; isIndex: boolean } {
  const urls = [...xml.matchAll(/<loc>\s*(?:<!\[CDATA\[)?\s*([^<\]]+?)\s*(?:\]\]>)?\s*<\/loc>/gi)].map((m) => decodeEntities(m[1]!));
  return { urls, isIndex: /<sitemapindex\b/i.test(xml) };
}

export const asArray = <T>(value: T | T[] | null | undefined): T[] => (value == null ? [] : Array.isArray(value) ? value : [value]);
