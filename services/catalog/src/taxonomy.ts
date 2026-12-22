import type { Shape } from "./dimensions.ts";
import type { Category, Group, Room } from "./types.ts";

export const GROUP_LABELS: Record<Group, string> = {
  seating: "Seating",
  tables: "Tables & desks",
  beds: "Beds",
  storage: "Storage",
  "kitchen-bath": "Kitchen, bath & laundry",
  outdoor: "Outdoor",
  decor: "Rugs, lighting & mirrors",
};

const category = (slug: string, label: string, group: Group, rooms: string, synonyms = ""): Category => ({
  slug,
  label,
  group,
  rooms: rooms.split(" ") as Room[],
  synonyms: synonyms ? synonyms.split(", ") : [],
});

export const CATEGORIES: readonly Category[] = [
  category("sofa", "Sofas", "seating", "living", "couch, settee"),
  category("loveseat", "Loveseats", "seating", "living bedroom", "small sofa, two seater, couch, settee"),
  category("sectional", "Sectionals", "seating", "living", "corner sofa, l shaped couch, modular sofa"),
  category("futon", "Futons", "seating", "living bedroom office", "sofa bed, sleeper, convertible couch"),
  category("chaise-lounge", "Chaise lounges", "seating", "living bedroom", "chaise longue"),
  category(
    "armchair",
    "Armchairs & accent chairs",
    "seating",
    "living bedroom office",
    "easy chair, lounge chair, club chair",
  ),
  category("recliner", "Recliners", "seating", "living", "reclining chair"),
  category("dining-chair", "Dining chairs", "seating", "dining kitchen", "kitchen chair, side chair"),
  category("office-chair", "Office chairs", "seating", "office", "desk chair, task chair"),
  category("stool", "Stools", "seating", "kitchen dining", "bar stool, counter stool"),
  category("bench", "Benches", "seating", "hallway bedroom dining", "entryway bench"),
  category("ottoman", "Ottomans & poufs", "seating", "living bedroom", "footstool, footrest, hassock"),
  category("coffee-table", "Coffee tables", "tables", "living", "cocktail table"),
  category("side-table", "Side tables", "tables", "living bedroom", "end table, accent table"),
  category("console-table", "Console tables", "tables", "hallway living", "entry table, sofa table, hall table"),
  category("dining-table", "Dining tables", "tables", "dining kitchen", "kitchen table, dinner table"),
  category("desk", "Desks", "tables", "office bedroom", "writing table, workstation"),
  category("table", "Other tables", "tables", "other"),
  category("bed", "Beds", "beds", "bedroom", "bed frame, bedstead, crib"),
  category("mattress", "Mattresses", "beds", "bedroom"),
  category("nightstand", "Nightstands", "beds", "bedroom", "bedside table, night table"),
  category("dresser", "Dressers", "storage", "bedroom closet", "chest of drawers, bureau, tallboy"),
  category("wardrobe", "Wardrobes & armoires", "storage", "bedroom closet", "armoire"),
  category("bookcase", "Bookcases & shelving", "storage", "living office garage", "bookshelf, shelves, shelving"),
  category(
    "tv-stand",
    "TV stands & media consoles",
    "storage",
    "living",
    "television stand, entertainment center, media unit",
  ),
  category("cabinet", "Cabinets & sideboards", "storage", "dining living", "credenza, buffet, cupboard"),
  category(
    "kitchen-island",
    "Kitchen islands & counters",
    "kitchen-bath",
    "kitchen",
    "counter, worktop, butcher block, prep table",
  ),
  category(
    "bar-cart",
    "Bar carts",
    "kitchen-bath",
    "dining kitchen living",
    "serving cart, drinks trolley, kitchen cart",
  ),
  category("bathroom-vanity", "Bathroom vanities", "kitchen-bath", "bathroom", "sink cabinet, washstand"),
  category(
    "laundry-storage",
    "Laundry storage",
    "kitchen-bath",
    "laundry closet",
    "hamper, laundry cabinet, laundry sorter",
  ),
  category("outdoor-sofa", "Outdoor sofas & benches", "outdoor", "outdoor", "patio couch, garden bench"),
  category(
    "outdoor-chair",
    "Outdoor chairs & loungers",
    "outdoor",
    "outdoor",
    "patio chair, sun lounger, adirondack, deck chair",
  ),
  category("outdoor-table", "Outdoor tables", "outdoor", "outdoor", "patio table, garden table"),
  category("rug", "Rugs", "decor", "living bedroom dining", "carpet, runner"),
  category("lamp", "Lamps & lighting", "decor", "living bedroom office", "light, chandelier, sconce, pendant"),
  category("mirror", "Mirrors", "decor", "bedroom bathroom hallway", "looking glass"),
];

/** What a search should find this category by. */
export const searchTermsFor = (c: Category) => [c.slug.replaceAll("-", " "), c.label, ...c.synonyms].join(" ");

/** How to read the sizes of things in this category. */
export function shapeOf(slug: string | null): Shape {
  if (slug === "bed" || slug === "mattress" || slug === "chaise-lounge") {
    return { lengthwise: true };
  }
  if (slug === "rug") {
    return { minHeightCm: 0.2 };
  }
  if (slug === "mirror") {
    return { minDepthCm: 0.5 };
  }
  return {};
}

/** Where furniture goes when its name says it lives outside. Rugs, lamps and the rest stay what they are. */
const OUTDOORS: Record<string, string> = {
  ...Object.fromEntries(["sofa", "loveseat", "sectional", "bench"].map((s) => [s, "outdoor-sofa"])),
  ...Object.fromEntries(["armchair", "recliner", "dining-chair", "chaise-lounge"].map((s) => [s, "outdoor-chair"])),
  ...Object.fromEntries(
    ["coffee-table", "side-table", "dining-table", "console-table", "table"].map((s) => [s, "outdoor-table"]),
  ),
};
const OUTDOOR = /\b(outdoors?|patio|garden|adirondack|sun loungers?|deck chairs?)\b/i;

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
  { slug: "desk", pattern: /\b(vanity|dressing|makeup) (tables?|desks?)\b|\bmakeup vanit(y|ies)\b/ },
  { slug: "bathroom-vanity", pattern: /\bvanit(y|ies)\b/ },
  { slug: "laundry-storage", pattern: /\b(hampers?|laundry (cabinets?|sorters?|baskets?|carts?|units?|towers?))\b/ },
  { slug: "bar-cart", pattern: /\b(bar|serving|kitchen|drinks?|tea|utility) (carts?|trolleys?)\b/ },
  { slug: "kitchen-island", pattern: /\b(islands?|counters?|butcher blocks?|prep tables?)\b/ },
  { slug: "futon", pattern: /\bfutons?( (sofa ?beds?|sofas?|couch(es)?|beds?|frames?))?\b/ },
  { slug: "chaise-lounge", pattern: /\b(chaise (lounges?|longues?)( chairs?)?|lounge chaises?)\b/ },
  { slug: "armchair", pattern: /\b(adirondacks?|loungers?)\b/ },
  { slug: "nightstand", pattern: /\b(night ?stands?|bed ?side (tables?|cabinets?|chests?)|bedside)\b/ },
  { slug: "console-table", pattern: /\b(console|sofa|entryway|entry|hall(way)?) tables?\b/ },
  { slug: "coffee-table", pattern: /\b(coffee|cocktail) tables?\b/ },
  { slug: "side-table", pattern: /\b(side|end|accent|drink|snack|nesting|c shaped) tables?\b|\bnesting tables?\b/ },
  { slug: "dining-table", pattern: /\b(dining|kitchen|dinner|extension) tables?\b/ },
  {
    slug: "tv-stand",
    pattern: /\b(tv|television|media|entertainment) (stands?|consoles?|units?|cabinets?|centers?|centres?)\b/,
  },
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
  {
    slug: "armchair",
    pattern: /\b(arm ?chairs?|accent chairs?|lounge chairs?|club chairs?|wingbacks?|rockers?|gliders?|chairs?)\b/,
  },
  { slug: "bench", pattern: /\bbench(es)?\b/ },
  { slug: "bed", pattern: /\b(beds?|bed ?frames?|day ?beds?|bunk|canopy bed|platform bed|cribs?)\b/ },
  { slug: "mattress", pattern: /\bmattress(es)?\b/ },
  { slug: "dresser", pattern: /\b(dressers?|chests? of drawers|tall ?boys?|low ?boys?|bureaus?)\b/ },
  { slug: "wardrobe", pattern: /\b(wardrobes?|armoires?)\b/ },
  {
    slug: "bookcase",
    pattern: /\b(book ?cases?|book ?shel(f|ves)|shelv(es|ing)|shelf|etag[eè]res?|display (units?|cases?))\b/,
  },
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

const tidy = (text: string) =>
  text
    .replaceAll(/[_\-–—/&()]+/g, " ")
    .replaceAll(/\s+/g, " ")
    .trim();

/**
 * In English the last noun names the thing ("table lamp" is a lamp, "sofa table" is a table), so of the
 * rules that match, the one whose match ends last wins. Rules listed first win a tie, which is how
 * "coffee table" beats "table".
 */
function matchName(name: string): string | null {
  let best: { slug: string; end: number } | null = null;
  for (const { slug, pattern } of RULES) {
    const hit = pattern.exec(name);
    if (!hit) {
      continue;
    }
    // A rule can match several times; the last one counts.
    const global = new RegExp(pattern.source, "g");
    let end = -1;
    for (let each = global.exec(name); each; each = global.exec(name)) {
      end = each.index + each[0].length;
    }
    if (!best || end > best.end) {
      best = { slug, end };
    }
  }
  return best?.slug ?? null;
}

/** The parts of a name, main one first. What follows "for" is what the thing goes with, not what it is. */
const partsOf = (name: string) =>
  name
    .split(/\sfor\s/i)[0]!
    .replaceAll("_", " ")
    .split(EXTRAS)
    .filter((part) => part.trim());

function match(text: string): string | null {
  for (const part of partsOf(text.toLowerCase())) {
    const slug = matchName(tidy(part));
    if (slug) {
      return slug;
    }
  }
  return null;
}

export type Classifiable = {
  title: string;
  productType?: string | null;
  breadcrumbs?: string[];
};

/** A category, a firm "this isn't furniture", or null: it may be furniture, but nothing says what kind. */
export type Classification = Category | "not-furniture" | null;

/**
 * Works out what a product is. The title wins, then the store's product type, then the category trail on its page.
 * Tags are left out on purpose: stores tag pillows "Sofas" so that people find them there.
 */
export function classify({ title, productType, breadcrumbs = [] }: Classifiable): Classification {
  // Only the main part of the name counts, so a "Sofa with Removable Cover" is still a sofa.
  if (NOT_FURNITURE_TITLE.test(partsOf(title)[0] ?? title)) {
    return "not-furniture";
  }
  if (productType && NOT_FURNITURE_TYPE.test(productType)) {
    return "not-furniture";
  }
  const said = [title, productType ?? "", ...breadcrumbs];
  const slug =
    match(title) ??
    (productType ? match(productType) : null) ??
    firstMatch(breadcrumbs) ??
    (said.some((text) => /\bchaises?\b/i.test(text)) ? "chaise-lounge" : null);
  if (!slug) {
    return null;
  }
  const outdoors = said.some((text) => OUTDOOR.test(text)) ? OUTDOORS[slug] : undefined;
  return categoryBySlug(outdoors ?? slug) ?? null;
}

function firstMatch(trail: string[]): string | null {
  // The closest-to-the-product entry is the most specific one.
  for (const crumb of [...trail].reverse()) {
    const slug = match(crumb);
    if (slug) {
      return slug;
    }
  }
  return null;
}
