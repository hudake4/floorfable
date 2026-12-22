import type { Category, Group } from "./types.ts";

export const GROUP_LABELS: Record<Group, string> = {
  seating: "Seating",
  tables: "Tables & desks",
  beds: "Beds",
  storage: "Storage",
  decor: "Rugs, lighting & mirrors",
};

const category = (slug: string, label: string, group: Group): Category => ({ slug, label, group });

export const CATEGORIES: readonly Category[] = [
  category("sofa", "Sofas", "seating"),
  category("loveseat", "Loveseats", "seating"),
  category("sectional", "Sectionals", "seating"),
  category("armchair", "Armchairs & accent chairs", "seating"),
  category("recliner", "Recliners", "seating"),
  category("dining-chair", "Dining chairs", "seating"),
  category("office-chair", "Office chairs", "seating"),
  category("stool", "Stools", "seating"),
  category("bench", "Benches", "seating"),
  category("ottoman", "Ottomans & poufs", "seating"),
  category("coffee-table", "Coffee tables", "tables"),
  category("side-table", "Side tables", "tables"),
  category("console-table", "Console tables", "tables"),
  category("dining-table", "Dining tables", "tables"),
  category("desk", "Desks", "tables"),
  category("table", "Other tables", "tables"),
  category("bed", "Beds", "beds"),
  category("mattress", "Mattresses", "beds"),
  category("nightstand", "Nightstands", "beds"),
  category("dresser", "Dressers", "storage"),
  category("wardrobe", "Wardrobes & armoires", "storage"),
  category("bookcase", "Bookcases & shelving", "storage"),
  category("tv-stand", "TV stands & media consoles", "storage"),
  category("cabinet", "Cabinets & sideboards", "storage"),
  category("rug", "Rugs", "decor"),
  category("lamp", "Lamps & lighting", "decor"),
  category("mirror", "Mirrors", "decor"),
];

const BY_SLUG = new Map(CATEGORIES.map((c) => [c.slug, c]));
export const categoryBySlug = (slug: string): Category | undefined => BY_SLUG.get(slug);

/**
 * Things that look like furniture by name but aren't one: covers, sheets, replacement parts, fees, swatches.
 * Checked against the title, so words that real furniture names use ("pillow", "leather", "legs") stay out.
 */
const NOT_FURNITURE_TITLE =
  /\b(slip ?covers?|covers?|swatch(es)?|samples?|gift ?cards?|e-?gift|shipping|warranty|protection plan|fees?|replacement|inserts?|toppers?|protectors?|straps?|leg kit|sheets?|duvets?|pillow ?cases?|blankets?|throws?|add-?ons?|skirts?|risers?|casters?|hardware|subscription)\b/i;

/** The same, but for the store's own product type, where "Fabric Yard" or "Serviceability" says it all. */
const NOT_FURNITURE_TYPE =
  /\b(swatch(es)?|samples?|fabric|yards?|yardage|serviceability|add-?ons?|accessor(y|ies)|shipping|hardware|subscription|gift ?cards?|fees?|hidden|bedding|linens?|duvet covers?|sheets?|pillows?|throws?|care|parts?)\b/i;

/**
 * Most specific first: "coffee table" has to be tried before "table" and "desk chair" before "desk".
 * Each pattern is matched against a lower-cased name where `_` and `-` have been turned into spaces.
 */
const RULES: readonly { slug: string; pattern: RegExp }[] = [
  { slug: "nightstand", pattern: /\b(night ?stands?|bed ?side (tables?|cabinets?|chests?)|bedside)\b/ },
  { slug: "console-table", pattern: /\b(console|sofa|entryway|entry|hall(way)?) tables?\b/ },
  { slug: "coffee-table", pattern: /\b(coffee|cocktail) tables?\b/ },
  { slug: "side-table", pattern: /\b(side|end|accent|drink|snack|nesting|c shaped) tables?\b|\bnesting tables?\b/ },
  { slug: "dining-table", pattern: /\b(dining|kitchen|dinner|extension) tables?\b/ },
  { slug: "tv-stand", pattern: /\b(tv|television|media|entertainment) (stands?|consoles?|units?|cabinets?|centers?|centres?)\b/ },
  { slug: "office-chair", pattern: /\b(desk|office|task|computer|gaming) chairs?\b/ },
  { slug: "dining-chair", pattern: /\b(dining|kitchen|side) chairs?\b/ },
  { slug: "stool", pattern: /\b(bar|counter|kitchen|vanity) stools?\b/ },
  { slug: "ottoman", pattern: /\b(ottomans?|poufs?|pouffes?|footstools?|footrests?)\b/ },
  { slug: "stool", pattern: /\bstools?\b/ },
  { slug: "desk", pattern: /\b(desks?|writing tables?|secretary)\b/ },
  { slug: "sectional", pattern: /\bsectionals?( sofas?| couch(es)?)?\b/ },
  { slug: "loveseat", pattern: /\b(love ?seats?|settees?)\b/ },
  { slug: "sofa", pattern: /\b(sofa ?beds?|sofas?|couch(es)?|sleeper)\b/ },
  { slug: "recliner", pattern: /\brecliners?\b/ },
  { slug: "armchair", pattern: /\b(arm ?chairs?|accent chairs?|lounge chairs?|club chairs?|wingbacks?|rockers?|gliders?|chairs?)\b/ },
  { slug: "bench", pattern: /\bbench(es)?\b/ },
  { slug: "bed", pattern: /\b(beds?|bed ?frames?|day ?beds?|bunk|canopy bed|platform bed|cribs?)\b/ },
  { slug: "mattress", pattern: /\bmattress(es)?\b/ },
  { slug: "dresser", pattern: /\b(dressers?|chests? of drawers|tall ?boys?|low ?boys?|bureaus?)\b/ },
  { slug: "wardrobe", pattern: /\b(wardrobes?|armoires?)\b/ },
  { slug: "bookcase", pattern: /\b(book ?cases?|book ?shel(f|ves)|shelv(es|ing)|shelf|etag[eè]res?|display (units?|cases?))\b/ },
  { slug: "cabinet", pattern: /\b(sideboards?|credenzas?|buffets?|cabinets?|storage chests?|trunks?)\b/ },
  { slug: "rug", pattern: /\brugs?\b/ },
  { slug: "mirror", pattern: /\bmirrors?\b/ },
  { slug: "lamp", pattern: /\b(lamps?|chandeliers?|pendants?|sconces?|lighting)\b/ },
  { slug: "table", pattern: /\btables?\b/ },
];

/**
 * Splits a name where the main product ends and extras begin: "Sofa + Ottoman", "Dresser | White Oak",
 * "Sofa in Natural Latex", "Dining Table with Bench".
 */
const EXTRAS = /\s(?:with|in|for|by|and|plus|w\/|[-–—+&|,:])\s|[|,+:]/;

const tidy = (text: string) => text.replace(/[_\-–—/&()]+/g, " ").replace(/\s+/g, " ").trim();

/**
 * In English the last noun names the thing ("table lamp" is a lamp, "sofa table" is a table), so of the
 * rules that match, the one whose match ends last wins. Rules listed first win a tie, which is how
 * "coffee table" beats "table".
 */
function matchName(name: string): string | null {
  let best: { slug: string; end: number } | null = null;
  for (const { slug, pattern } of RULES) {
    const hit = pattern.exec(name);
    if (!hit) continue;
    // A rule can match several times; the last one counts.
    const global = new RegExp(pattern.source, "g");
    let end = -1;
    for (let each = global.exec(name); each; each = global.exec(name)) end = each.index + each[0].length;
    if (!best || end > best.end) best = { slug, end };
  }
  return best?.slug ?? null;
}

function match(text: string): string | null {
  for (const part of text.toLowerCase().replace(/_/g, " ").split(EXTRAS)) {
    const slug = matchName(tidy(part));
    if (slug) return slug;
  }
  return null;
}

export interface Classifiable {
  title: string;
  productType?: string | null;
  breadcrumbs?: string[];
}

/**
 * Works out what a product is, or gives null when it isn't furniture we list.
 * The title wins, then the store's product type, then the category trail on its page.
 * Tags are left out on purpose: stores tag pillows "Sofas" so that people find them there.
 */
export function classify({ title, productType, breadcrumbs }: Classifiable): Category | null {
  if (NOT_FURNITURE_TITLE.test(title)) return null;
  if (productType && NOT_FURNITURE_TYPE.test(productType)) return null;
  const slug = match(title) ?? (productType ? match(productType) : null) ?? firstMatch(breadcrumbs ?? []);
  return slug ? (categoryBySlug(slug) ?? null) : null;
}

function firstMatch(trail: string[]): string | null {
  // The closest-to-the-product entry is the most specific one.
  for (const crumb of [...trail].reverse()) {
    const slug = match(crumb);
    if (slug) return slug;
  }
  return null;
}
