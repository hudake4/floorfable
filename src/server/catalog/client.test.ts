import { afterEach, describe, expect, it, vi } from "vitest";

import { ROOMS } from "../../../services/catalog/src/types.ts";
import { itemAt } from "../../lib/item-at.ts";
import { roomKindSchema } from "../../lib/plan/schema.ts";
import { findFurniture, searchFurniture } from "./client.ts";

const variant = {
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
};

const product = {
  id: "shop:a/1",
  source: "shop",
  status: "available",
  url: "https://shop.test/a",
  title: "Aria Sofa",
  brand: null,
  description: "Deep and comfy.",
  category: { slug: "sofa", label: "Sofas", group: "seating", rooms: ["living"] },
  images: [
    {
      url: "https://pictures.test/full.webp",
      thumbnailUrl: "https://pictures.test/thumbnail.webp",
      widthPx: 1600,
      heightPx: 1200,
    },
  ],
  variants: [variant],
  firstSeenAt: "2026-12-21T21:00:00.000Z",
  updatedAt: "2026-12-21T21:00:00.000Z",
};

function answer(body: unknown, status = 200) {
  const fetch = vi
    .fn<(url: URL, init: RequestInit) => Promise<Response>>()
    .mockResolvedValue(Response.json(body, { status }));
  vi.stubGlobal("fetch", fetch);
  return fetch;
}

describe("the furniture catalog client", () => {
  afterEach(() => {
    vi.unstubAllGlobals();
    vi.unstubAllEnvs();
  });

  it("asks with the token and reads the answer", async () => {
    vi.stubEnv("CATALOG_API_URL", "https://catalog.test");
    vi.stubEnv("CATALOG_API_TOKEN", "secret");
    const price = { min: 1000, max: 1000, currency: "USD" };
    const fetch = answer({
      items: [{ ...product, price, matchingVariantIds: ["shop:a:1"] }],
      total: 1,
      limit: 24,
      offset: 0,
    });
    const { items } = await searchFurniture({ category: ["sofa", "sectional"], maxWidth: 220, inStock: true });
    const { variants } = itemAt(items, 0);

    expect(itemAt(variants, 0).sceneSize.x).toBe(2.134);

    const [url, init] = itemAt(fetch.mock.calls, 0);

    expect(url.href).toBe("https://catalog.test/v1/products?category=sofa%2Csectional&maxWidth=220&inStock=true");
    expect(init.headers).toStrictEqual({ authorization: "Bearer secret" });
  });

  it("gives null for a product that never was, and says what else went wrong", async () => {
    const fetch = answer({ product });

    await expect(findFurniture("shop:a/1")).resolves.toMatchObject({ title: "Aria Sofa" });

    const [url] = itemAt(fetch.mock.calls, 0);

    expect(url.pathname).toBe("/v1/products/shop%3Aa%2F1");

    answer({ error: "No such product." }, 404);

    await expect(findFurniture("x")).resolves.toBeNull();

    answer({ error: "Unknown room: attic." }, 400);

    await expect(searchFurniture({ room: ["attic"] })).rejects.toMatchObject({
      status: 400,
      message: "Unknown room: attic.",
    });
  });

  it("refuses furniture without a full size", async () => {
    const dimensions = { widthCm: 200, depthCm: 90, heightCm: null };
    answer({ product: { ...product, variants: [{ ...variant, dimensions }] } });

    await expect(findFurniture("a")).rejects.toThrow(/doesn't know/u);
  });

  it("means the same rooms as the floor plan", () => {
    expect([...ROOMS]).toStrictEqual(roomKindSchema.options);
  });
});
