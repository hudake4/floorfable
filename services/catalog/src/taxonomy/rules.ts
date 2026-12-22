export type Rule = { slug: string; pattern: RegExp };

export const RULES: readonly Rule[] = [
  { slug: "desk", pattern: /\b(?:vanity|dressing|makeup) (?:tables?|desks?)\b|\bmakeup vanit(?:y|ies)\b/gu },
  { slug: "bathroom-vanity", pattern: /\bvanit(?:y|ies)\b/gu },
  {
    slug: "laundry-storage",
    pattern: /\b(?:hampers?|laundry (?:cabinets?|sorters?|baskets?|carts?|units?|towers?))\b/gu,
  },
  { slug: "bar-cart", pattern: /\b(?:bar|serving|kitchen|drinks?|tea|utility) (?:carts?|trolleys?)\b/gu },
  { slug: "kitchen-island", pattern: /\b(?:islands?|counters?|butcher blocks?|prep tables?)\b/gu },
  { slug: "futon", pattern: /\bfutons?(?: (?:sofa ?beds?|sofas?|couch(?:es)?|beds?|frames?))?\b/gu },
  { slug: "chaise-lounge", pattern: /\b(?:chaise (?:lounges?|longues?)(?: chairs?)?|lounge chaises?)\b/gu },
  { slug: "armchair", pattern: /\b(?:adirondacks?|loungers?)\b/gu },
  { slug: "nightstand", pattern: /\b(?:night ?stands?|bed ?side (?:tables?|cabinets?|chests?)|bedside)\b/gu },
  { slug: "console-table", pattern: /\b(?:console|sofa|entryway|entry|hall(?:way)?) tables?\b/gu },
  { slug: "coffee-table", pattern: /\b(?:coffee|cocktail) tables?\b/gu },
  { slug: "side-table", pattern: /\b(?:side|end|accent|drink|snack|nesting|c shaped) tables?\b|\bnesting tables?\b/gu },
  { slug: "dining-table", pattern: /\b(?:dining|kitchen|dinner|extension) tables?\b/gu },
  {
    slug: "tv-stand",
    pattern: /\b(?:tv|television|media|entertainment) (?:stands?|consoles?|units?|cabinets?|centers?|centres?)\b/gu,
  },
  { slug: "office-chair", pattern: /\b(?:desk|office|task|computer|gaming) chairs?\b/gu },
  { slug: "dining-chair", pattern: /\b(?:dining|kitchen|side) chairs?\b/gu },
  { slug: "stool", pattern: /\b(?:bar|counter|kitchen|vanity) stools?\b/gu },
  { slug: "ottoman", pattern: /\b(?:ottomans?|poufs?|pouffes?|footstools?|footrests?)\b/gu },
  { slug: "stool", pattern: /\bstools?\b/gu },
  { slug: "desk", pattern: /\b(?:desks?|writing tables?|secretary)\b/gu },
  { slug: "sectional", pattern: /\bsectionals?(?: sofas?| couch(?:es)?)?\b/gu },
  { slug: "loveseat", pattern: /\b(?:love ?seats?|settees?)\b/gu },
  { slug: "sofa", pattern: /\b(?:sofa ?beds?|sofas?|couch(?:es)?|sleeper)\b/gu },
  { slug: "recliner", pattern: /\brecliners?\b/gu },
  {
    slug: "armchair",
    pattern: /\b(?:arm ?chairs?|accent chairs?|lounge chairs?|club chairs?|wingbacks?|rockers?|gliders?|chairs?)\b/gu,
  },
  { slug: "bench", pattern: /\bbench(?:es)?\b/gu },
  { slug: "bed", pattern: /\b(?:beds?|bed ?frames?|day ?beds?|bunk|canopy bed|platform bed|cribs?)\b/gu },
  { slug: "mattress", pattern: /\bmattress(?:es)?\b/gu },
  { slug: "dresser", pattern: /\b(?:dressers?|chests? of drawers|tall ?boys?|low ?boys?|bureaus?)\b/gu },
  { slug: "wardrobe", pattern: /\b(?:wardrobes?|armoires?)\b/gu },
  {
    slug: "bookcase",
    pattern: /\b(?:book ?cases?|book ?shel(?:f|ves)|shelv(?:es|ing)|shelf|etag[eè]res?|display (?:units?|cases?))\b/gu,
  },
  { slug: "cabinet", pattern: /\b(?:sideboards?|credenzas?|buffets?|cabinets?|storage chests?|trunks?)\b/gu },
  { slug: "rug", pattern: /\brugs?\b/gu },
  { slug: "mirror", pattern: /\bmirrors?\b/gu },
  { slug: "lamp", pattern: /\b(?:lamps?|chandeliers?|pendants?|sconces?|lighting)\b/gu },
  { slug: "table", pattern: /\btables?\b/gu },
];

export const OUTDOOR = /\b(?:outdoors?|patio|garden|adirondack|sun loungers?|deck chairs?)\b/iu;

export const NOT_FURNITURE_TITLE =
  /\b(?:slip ?covers?|covers?|swatch(?:es)?|samples?|gift ?cards?|e-?gift|shipping|warranty|protection plan|fees?|replacement|inserts?|toppers?|protectors?|straps?|leg kit|sheets?|duvets?|pillow ?cases?|blankets?|throws?|add-?ons?|skirts?|risers?|casters?|hardware|subscription)\b/iu;

export const NOT_FURNITURE_TYPE =
  /\b(?:swatch(?:es)?|samples?|fabric|yards?|yardage|serviceability|add-?ons?|accessor(?:y|ies)|shipping|hardware|subscription|gift ?cards?|fees?|hidden|bedding|linens?|duvet covers?|sheets?|pillows?|throws?|care|parts?)\b/iu;
