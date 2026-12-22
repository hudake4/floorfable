import { describe, expect, it } from "vitest";

import { CATEGORIES, categoryBySlug, classify, searchTermsFor } from "./taxonomy.ts";
import { ROOMS } from "./types.ts";

const slug = (title: string, productType?: string, breadcrumbs?: string[]) => {
  const found = classify({ title, productType, breadcrumbs });
  return found === null || found === "not-furniture" ? found : found.slug;
};

describe("classify", () => {
  it("names the main kinds of furniture", () => {
    expect(slug("Thatcher Sofa in Natural Latex", "Sofa")).toBe("sofa");
    expect(slug("Harper Leather Couch")).toBe("sofa");
    expect(slug("Corner Sectional Sofa")).toBe("sectional");
    expect(slug("Nolan Armchair")).toBe("armchair");
    expect(slug("Mid-Century Walnut Coffee Table")).toBe("coffee-table");
    expect(slug("Marble Side Table")).toBe("side-table");
    expect(slug("Oak Dining Table")).toBe("dining-table");
    expect(slug("Standing Desk")).toBe("desk");
    expect(slug("Atten 4 Drawer Dresser | White Oak | Matte Brass Knobs", "Clearance")).toBe("dresser");
    expect(slug("Walnut Bookshelf")).toBe("bookcase");
    expect(slug("Cane Sideboard")).toBe("cabinet");
    expect(slug("Wool Area Rug 8x10")).toBe("rug");
  });

  it("lets the last noun decide, so compound names land where people expect", () => {
    expect(slug("Sofa Table")).toBe("console-table");
    expect(slug("Table Lamp")).toBe("lamp");
    expect(slug("Desk Lamp")).toBe("lamp");
    expect(slug("Desk Chair")).toBe("office-chair");
    expect(slug("Dining Chair")).toBe("dining-chair");
    expect(slug("Bar Stool")).toBe("stool");
    expect(slug("Storage Ottoman")).toBe("ottoman");
    expect(slug("Sofa Bed")).toBe("sofa");
    expect(slug("Bedside Table")).toBe("nightstand");
    expect(slug("TV Stand")).toBe("tv-stand");
    expect(slug("Media Console")).toBe("tv-stand");
  });

  it("looks only at the main part of a name, not the extras that come with it", () => {
    expect(slug("Kova Pillow Modular 2-Piece Sofa + Ottoman")).toBe("sofa");
    expect(slug("Dining Table with Bench")).toBe("dining-table");
    expect(slug("Coffee Table with Storage Ottoman")).toBe("coffee-table");
    expect(slug("Walnut Bed Frame with Headboard")).toBe("bed");
  });

  it("reads underscores, as in the names some stores give their modules", () => {
    expect(slug("Two-Piece Form Sectional_LTP")).toBe("sectional");
  });

  it("falls back on the store's product type, then its category trail", () => {
    expect(slug("Form Left Arm Chaise_LTP", "Sectionals")).toBe("sectional");
    expect(slug("The Kaya", "Accent Chair")).toBe("armchair");
    expect(slug("Pax", "Bench")).toBe("bench");
    expect(slug("Shelving & Storage unit X", "Shelving & Storage")).toBe("bookcase");
    expect(slug("The Aria", undefined, ["Home", "Sofas", "The Aria"])).toBe("sofa");
    expect(slug("The Aria", "", ["Home", "Furniture", "Dressers"])).toBe("dresser");
  });

  it("prefers the title to a product type that is only a label", () => {
    expect(slug("Atten Dresser", "Clearance")).toBe("dresser");
    expect(slug("Mystery Piece", "Clearance")).toBeNull();
  });

  it("throws out what isn't furniture", () => {
    expect(slug("Hudsonia Carbon", "Fabric Sample")).toBe("not-furniture");
    expect(slug("Hudsonia Carbon", "Fabric Yard")).toBe("not-furniture");
    expect(slug("Serviceability - Sofa", "Serviceability")).toBe("not-furniture");
    expect(slug("Sofa Leg Kit")).toBe("not-furniture");
    expect(slug("Sofa Cover in Linen")).toBe("not-furniture");
    expect(slug("Bed Sheets Set")).toBe("not-furniture");
    expect(slug("Mattress Topper")).toBe("not-furniture");
    expect(slug("Bed Add-On: Underbed Storage")).toBe("not-furniture");
    expect(slug("Replacement Table Legs")).toBe("not-furniture");
    expect(slug("Recycling Fee")).toBe("not-furniture");
    expect(slug("Free Fabric Swatch")).toBe("not-furniture");
    expect(slug("Gift Card")).toBe("not-furniture");
    expect(slug("The Lumbar Pillow in Cactus Leather")).toBeNull();
  });

  it("keeps furniture whose extras sound like accessories", () => {
    expect(slug("Sofa with Removable Cover")).toBe("sofa");
    expect(slug("Sofa with Throw Pillows")).toBe("sofa");
    expect(slug("Oak Shelf with Brass Hardware")).toBe("bookcase");
    expect(slug("Cover for Sofa")).toBe("not-furniture");
    expect(slug("Cushion for Sofa")).toBeNull();
  });

  it("covers kitchens, bathrooms, laundries and the outdoors", () => {
    expect(slug("Marble Kitchen Island")).toBe("kitchen-island");
    expect(slug("Butcher Block Counter")).toBe("kitchen-island");
    expect(slug("Counter Stool")).toBe("stool");
    expect(slug("Double Sink Bathroom Vanity")).toBe("bathroom-vanity");
    expect(slug("Vanity Table")).toBe("desk");
    expect(slug("Vanity Mirror")).toBe("mirror");
    expect(slug("Brass Bar Cart")).toBe("bar-cart");
    expect(slug("Laundry Hamper")).toBe("laundry-storage");
    expect(slug("Kyoto Futon")).toBe("futon");
    expect(slug("Velvet Chaise Lounge")).toBe("chaise-lounge");
    expect(slug("Nolan Chaise")).toBe("chaise-lounge");
    expect(slug("Outdoor Sectional")).toBe("outdoor-sofa");
    expect(slug("Relay Coffee Table", "Outdoor Furniture")).toBe("outdoor-table");
    expect(slug("Adirondack Chair")).toBe("outdoor-chair");
    expect(slug("Indoor/Outdoor Rug")).toBe("rug");
  });

  it("does not take tags or loose words for a category", () => {
    expect(slug("Velvet Throw Pillow")).toBe("not-furniture");
    expect(slug("Wooden Hanger Set")).toBeNull();
  });
});

describe("categories", () => {
  it("has unique slugs and every one can be looked up", () => {
    expect(new Set(CATEGORIES.map((c) => c.slug)).size).toBe(CATEGORIES.length);
    for (const c of CATEGORIES) {
      expect(categoryBySlug(c.slug)).toBe(c);
    }
  });

  it("has something for every kind of room and can be found by other names", () => {
    const rooms = new Set(CATEGORIES.flatMap((c) => c.rooms));
    expect(ROOMS.filter((room) => !rooms.has(room))).toEqual([]);
    expect(searchTermsFor(categoryBySlug("sofa")!)).toContain("couch");
  });
});
