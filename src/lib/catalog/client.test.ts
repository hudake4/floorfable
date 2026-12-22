import { afterEach, describe, expect, it, vi } from "vitest";
import { ROOMS } from "../../../services/catalog/src/types.ts";
import { ROOM_KINDS } from "../plan/schema.ts";
import { getFurniture, searchFurniture } from "./client.ts";

const product = {
  id: "shop:a/1",
  source: "shop",
  status: "available",
  url: "https://shop.test/a",
  title: "Aria Sofa",
  brand: null,
  description: "Deep and comfy.",
  category: { slug: "sofa", label: "Sofas", group: "seating", rooms: ["living"] },
  images: [{ url: "https://pictures.test/full.webp", thumbnailUrl: "https://pictures.test/thumbnail.webp", widthPx: 1600, heightPx: 1200 }],
  variants: [
    {
      id: "shop:a:1",
      title: null,
      sku: null,
      price: 1000,
      compareAtPrice: null,
      currency: "USD",
      inStock: true,
      discontinued: false,
      dimensions: { widthCm: 213.4, depthCm: 91.4, heightCm: 81.3, heightIsNominal: false },
      sceneSize: { x: 2.134, y: 0.813, z: 0.914 },
    },
  ],
  firstSeenAt: "2026-12-21T21:00:00.000Z",
  updatedAt: "2026-12-21T21:00:00.000Z",
};

function answer(body: unknown, status = 200) {
  const fetch = vi.fn(async (_url: URL, _init: RequestInit) => Response.json(body, { status }));
  vi.stubGlobal("fetch", fetch);
  return fetch;
}

afterEach(() => {
  vi.unstubAllGlobals();
  vi.unstubAllEnvs();
});

describe("the furniture catalog client", () => {
  it("asks with the token and reads the answer", async () => {
    vi.stubEnv("CATALOG_API_URL", "https://catalog.test");
    vi.stubEnv("CATALOG_API_TOKEN", "secret");
    const fetch = answer({ items: [{ ...product, price: { min: 1000, max: 1000, currency: "USD" }, matchingVariantIds: ["shop:a:1"] }], total: 1, limit: 24, offset: 0 });
    const { items } = await searchFurniture({ category: ["sofa", "sectional"], maxWidth: 220, inStock: true, q: undefined });
    expect(items[0]!.variants[0]!.sceneSize.x).toBe(2.134);
    const [url, init] = fetch.mock.calls[0]!;
    expect(url.href).toBe("https://catalog.test/v1/products?category=sofa%2Csectional&maxWidth=220&inStock=true");
    expect(init.headers).toEqual({ authorization: "Bearer secret" });
  });

  it("gives null for a product that never was, and says what else went wrong", async () => {
    const fetch = answer({ product });
    expect((await getFurniture("shop:a/1"))!.title).toBe("Aria Sofa");
    expect(fetch.mock.calls[0]![0].pathname).toBe("/v1/products/shop%3Aa%2F1");
    answer({ error: "No such product." }, 404);
    expect(await getFurniture("x")).toBeNull();
    answer({ error: "Unknown room: attic." }, 400);
    await expect(searchFurniture({ room: ["attic"] })).rejects.toMatchObject({ status: 400, message: "Unknown room: attic." });
  });

  it("refuses furniture without a full size", async () => {
    answer({ product: { ...product, variants: [{ ...product.variants[0], dimensions: { widthCm: 200, depthCm: 90, heightCm: null } }] } });
    await expect(getFurniture("a")).rejects.toThrow(/doesn't know/);
  });

  it("means the same rooms as the floor plan", () => {
    expect([...ROOMS]).toEqual([...ROOM_KINDS]);
  });
});
