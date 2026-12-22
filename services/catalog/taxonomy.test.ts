import { describe, expect, it } from "vitest";
import { CATEGORIES, categoryBySlug, classify } from "./taxonomy.ts";

const slug = (title: string, productType?: string, breadcrumbs?: string[]) => classify({ title, productType, breadcrumbs })?.slug ?? null;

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
    expect(slug("Hudsonia Carbon", "Fabric Sample")).toBeNull();
    expect(slug("Hudsonia Carbon", "Fabric Yard")).toBeNull();
    expect(slug("Serviceability - Sofa", "Serviceability")).toBeNull();
    expect(slug("Sofa Leg Kit")).toBeNull();
    expect(slug("Sofa Cover in Linen")).toBeNull();
    expect(slug("Bed Sheets Set")).toBeNull();
    expect(slug("Mattress Topper")).toBeNull();
    expect(slug("Bed Add-On: Underbed Storage")).toBeNull();
    expect(slug("Replacement Table Legs")).toBeNull();
    expect(slug("Recycling Fee")).toBeNull();
    expect(slug("Free Fabric Swatch")).toBeNull();
    expect(slug("Gift Card")).toBeNull();
    expect(slug("The Lumbar Pillow in Cactus Leather")).toBeNull();
  });

  it("does not take tags or loose words for a category", () => {
    expect(slug("Velvet Throw Pillow")).toBeNull();
    expect(slug("Wooden Hanger Set")).toBeNull();
  });
});

describe("categories", () => {
  it("has unique slugs and every one can be looked up", () => {
    expect(new Set(CATEGORIES.map((c) => c.slug)).size).toBe(CATEGORIES.length);
    for (const c of CATEGORIES) expect(categoryBySlug(c.slug)).toBe(c);
  });
});
