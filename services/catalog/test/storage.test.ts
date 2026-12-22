import { randomUUID } from "node:crypto";

import sharp from "sharp";
import { afterAll, beforeAll, describe, expect, it } from "vitest";

import { convertImage, mirrorPending, sniffImage } from "../src/images.ts";
import { silentLogger } from "../src/log.ts";
import { S3Storage } from "../src/storage.ts";
import { fakeHttp } from "../src/testing.ts";
import { createWorld, picture, raw } from "./harness.ts";
import type { World } from "./harness.ts";

describe("convertImage", () => {
  it("makes a full picture and a thumbnail, both WebP", async () => {
    const converted = await convertImage(await picture("#336699", 3000, 2000));
    expect(converted).toMatchObject({ widthPx: 1600, heightPx: 1067 });
    expect(sniffImage(converted.full)).toBe("image/webp");
    expect((await sharp(converted.thumbnail).metadata()).width).toBe(400);
  });

  it("refuses what isn't a picture, whatever it is called", async () => {
    const jpeg = await picture();
    await expect(convertImage(Buffer.from('<svg xmlns="http://www.w3.org/2000/svg"/>'))).rejects.toThrow(
      /isn't a JPEG/,
    );
    await expect(convertImage(jpeg.subarray(0, 200))).rejects.toThrow(/couldn't be read/);
    await expect(convertImage(await picture("#fff", 50, 50))).rejects.toThrow(/only 50 x 50/);
    await expect(convertImage(await picture("#fff", 9000, 9000))).rejects.toThrow(/couldn't be read/);
  });
});

describe("mirroring", () => {
  let world: World;
  beforeAll(async () => {
    world = await createWorld();
  });
  afterAll(async () => world.drop());

  it("stores the same picture once, and tries again after a passing failure", async () => {
    await world.scrape([raw("a"), raw("b"), raw("c")]);
    world.web["https://cdn.test/c.jpg"] = new Error("reset");
    await world.mirror();
    expect(world.storage.objects.size).toBe(2);
    expect((await world.state("shop:c"))!.state).toBe("staged");

    delete world.web["https://cdn.test/c.jpg"];
    await world.pool.query("UPDATE product_images SET next_attempt_at = now() WHERE status = 'pending'");
    await world.mirror();
    expect((await world.state("shop:c"))!.state).toBe("published");
  });

  it("never hands one picture to two workers", async () => {
    await world.scrape(Array.from({ length: 12 }, (_, i) => raw(`many-${i}`)));
    const deps = {
      pool: world.pool,
      http: {
        ...fakeHttp({}),
        download: async (url: string) => ({ status: 200, ok: true, bytes: await picture(), url }),
      },
      storage: world.storage,
      log: silentLogger,
    };
    const claimed = await Promise.all([1, 2, 3, 4].map(async () => mirrorPending(deps, 6)));
    expect(claimed.reduce((sum, c) => sum + c.claimed, 0)).toBe(12);
  });
});

/** Runs against a real RustFS (or any S3 store): set S3_TEST_ENDPOINT, S3_TEST_ACCESS_KEY and S3_TEST_SECRET_KEY. */
const endpoint = process.env.S3_TEST_ENDPOINT;
describe.skipIf(!endpoint)("a real S3 store", () => {
  it("serves mirrored pictures to other sites while the retailer is unreachable", async () => {
    const world = await createWorld();
    const bucket = `catalog-test-${randomUUID()}`;
    const storage = new S3Storage({
      endpoint,
      region: "us-east-1",
      bucket,
      accessKeyId: process.env.S3_TEST_ACCESS_KEY!,
      secretAccessKey: process.env.S3_TEST_SECRET_KEY!,
      manageBucket: true,
      corsOrigins: ["https://floorfable.test"],
    });
    try {
      await storage.prepareBucket();
      await storage.prepareBucket();
      await world.scrape([raw("a")]);
      const online = {
        ...fakeHttp({}),
        download: async (url: string) => ({ status: 200, ok: true, bytes: await picture(), url }),
      };
      await mirrorPending({ pool: world.pool, http: online, storage, log: silentLogger });

      // From here on nothing can reach the retailer: the API and the browser only ever see our copy.
      const { body } = await world.api({ imageBaseUrl: `${endpoint}/${bucket}` })("/v1/products/shop:a");
      for (const url of [body.product.images[0].url, body.product.images[0].thumbnailUrl]) {
        const response = await fetch(url, { headers: { origin: "https://floorfable.test" } });
        expect(response.status, url).toBe(200);
        expect(response.headers.get("access-control-allow-origin")).toMatch(/^(\*|https:\/\/floorfable\.test)$/);
        expect(response.headers.get("content-type")).toBe("image/webp");
        expect(response.headers.get("cache-control")).toContain("immutable");
        expect(sniffImage(Buffer.from(await response.arrayBuffer()))).toBe("image/webp");
      }
      expect((await fetch(`${endpoint}/${bucket}`)).status).toBe(403);
    } finally {
      storage.close();
      await world.drop();
    }
  });
});
