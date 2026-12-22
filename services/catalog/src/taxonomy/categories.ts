import type { Category, Group } from "../types.ts";

type Grouped = Omit<Category, "group">;

const SEATING: readonly Grouped[] = [
  { slug: "sofa", label: "Sofas", rooms: ["living"], synonyms: ["couch", "settee"] },
  {
    slug: "loveseat",
    label: "Loveseats",
    rooms: ["living", "bedroom"],
    synonyms: ["small sofa", "two seater", "couch", "settee"],
  },
  {
    slug: "sectional",
    label: "Sectionals",
    rooms: ["living"],
    synonyms: ["corner sofa", "l shaped couch", "modular sofa"],
  },
  {
    slug: "futon",
    label: "Futons",
    rooms: ["living", "bedroom", "office"],
    synonyms: ["sofa bed", "sleeper", "convertible couch"],
  },
  { slug: "chaise-lounge", label: "Chaise lounges", rooms: ["living", "bedroom"], synonyms: ["chaise longue"] },
  {
    slug: "armchair",
    label: "Armchairs & accent chairs",
    rooms: ["living", "bedroom", "office"],
    synonyms: ["easy chair", "lounge chair", "club chair"],
  },
  { slug: "recliner", label: "Recliners", rooms: ["living"], synonyms: ["reclining chair"] },
  {
    slug: "dining-chair",
    label: "Dining chairs",
    rooms: ["dining", "kitchen"],
    synonyms: ["kitchen chair", "side chair"],
  },
  { slug: "office-chair", label: "Office chairs", rooms: ["office"], synonyms: ["desk chair", "task chair"] },
  { slug: "stool", label: "Stools", rooms: ["kitchen", "dining"], synonyms: ["bar stool", "counter stool"] },
  { slug: "bench", label: "Benches", rooms: ["hallway", "bedroom", "dining"], synonyms: ["entryway bench"] },
  {
    slug: "ottoman",
    label: "Ottomans & poufs",
    rooms: ["living", "bedroom"],
    synonyms: ["footstool", "footrest", "hassock"],
  },
];

const TABLES: readonly Grouped[] = [
  { slug: "coffee-table", label: "Coffee tables", rooms: ["living"], synonyms: ["cocktail table"] },
  { slug: "side-table", label: "Side tables", rooms: ["living", "bedroom"], synonyms: ["end table", "accent table"] },
  {
    slug: "console-table",
    label: "Console tables",
    rooms: ["hallway", "living"],
    synonyms: ["entry table", "sofa table", "hall table"],
  },
  {
    slug: "dining-table",
    label: "Dining tables",
    rooms: ["dining", "kitchen"],
    synonyms: ["kitchen table", "dinner table"],
  },
  { slug: "desk", label: "Desks", rooms: ["office", "bedroom"], synonyms: ["writing table", "workstation"] },
  { slug: "table", label: "Other tables", rooms: ["other"], synonyms: [] },
];

const BEDS: readonly Grouped[] = [
  { slug: "bed", label: "Beds", rooms: ["bedroom"], synonyms: ["bed frame", "bedstead", "crib"] },
  { slug: "mattress", label: "Mattresses", rooms: ["bedroom"], synonyms: [] },
  { slug: "nightstand", label: "Nightstands", rooms: ["bedroom"], synonyms: ["bedside table", "night table"] },
];

const STORAGE: readonly Grouped[] = [
  {
    slug: "dresser",
    label: "Dressers",
    rooms: ["bedroom", "closet"],
    synonyms: ["chest of drawers", "bureau", "tallboy"],
  },
  { slug: "wardrobe", label: "Wardrobes & armoires", rooms: ["bedroom", "closet"], synonyms: ["armoire"] },
  {
    slug: "bookcase",
    label: "Bookcases & shelving",
    rooms: ["living", "office", "garage"],
    synonyms: ["bookshelf", "shelves", "shelving"],
  },
  {
    slug: "tv-stand",
    label: "TV stands & media consoles",
    rooms: ["living"],
    synonyms: ["television stand", "entertainment center", "media unit"],
  },
  {
    slug: "cabinet",
    label: "Cabinets & sideboards",
    rooms: ["dining", "living"],
    synonyms: ["credenza", "buffet", "cupboard"],
  },
];

const KITCHEN_AND_BATH: readonly Grouped[] = [
  {
    slug: "kitchen-island",
    label: "Kitchen islands & counters",
    rooms: ["kitchen"],
    synonyms: ["counter", "worktop", "butcher block", "prep table"],
  },
  {
    slug: "bar-cart",
    label: "Bar carts",
    rooms: ["dining", "kitchen", "living"],
    synonyms: ["serving cart", "drinks trolley", "kitchen cart"],
  },
  { slug: "bathroom-vanity", label: "Bathroom vanities", rooms: ["bathroom"], synonyms: ["sink cabinet", "washstand"] },
  {
    slug: "laundry-storage",
    label: "Laundry storage",
    rooms: ["laundry", "closet"],
    synonyms: ["hamper", "laundry cabinet", "laundry sorter"],
  },
];

const OUTDOOR: readonly Grouped[] = [
  {
    slug: "outdoor-sofa",
    label: "Outdoor sofas & benches",
    rooms: ["outdoor"],
    synonyms: ["patio couch", "garden bench"],
  },
  {
    slug: "outdoor-chair",
    label: "Outdoor chairs & loungers",
    rooms: ["outdoor"],
    synonyms: ["patio chair", "sun lounger", "adirondack", "deck chair"],
  },
  { slug: "outdoor-table", label: "Outdoor tables", rooms: ["outdoor"], synonyms: ["patio table", "garden table"] },
];

const DECOR: readonly Grouped[] = [
  { slug: "rug", label: "Rugs", rooms: ["living", "bedroom", "dining"], synonyms: ["carpet", "runner"] },
  {
    slug: "lamp",
    label: "Lamps & lighting",
    rooms: ["living", "bedroom", "office"],
    synonyms: ["light", "chandelier", "sconce", "pendant"],
  },
  { slug: "mirror", label: "Mirrors", rooms: ["bedroom", "bathroom", "hallway"], synonyms: ["looking glass"] },
];

export const CATEGORIES: readonly Category[] = [
  ...inGroup("seating", SEATING),
  ...inGroup("tables", TABLES),
  ...inGroup("beds", BEDS),
  ...inGroup("storage", STORAGE),
  ...inGroup("kitchen-bath", KITCHEN_AND_BATH),
  ...inGroup("outdoor", OUTDOOR),
  ...inGroup("decor", DECOR),
];

function inGroup(group: Group, categories: readonly Grouped[]): Category[] {
  return categories.map((category) => ({ ...category, group }));
}
