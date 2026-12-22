import { randomUUID } from "node:crypto";
import { env } from "node:process";

import { expect, it } from "vitest";

import type { Product } from "../src/contract.ts";
import { productResponseSchema } from "../src/contract.ts";
import { sniffImage } from "../src/images/sniff-image.ts";
import { inTurn } from "../src/in-turn.ts";
import { S3Storage } from "../src/storage.ts";
import { makeRaw } from "./support/make.ts";
import { createWorld } from "./support/world.ts";

const SITE = "https://floorfable.test";
const { S3_TEST_ENDPOINT: endpoint = "", S3_TEST_ACCESS_KEY = "", S3_TEST_SECRET_KEY = "" } = env;

function openBucket(bucket: string): S3Storage {
  return new S3Storage({
    endpoint,
    region: "us-east-1",
    bucket,
    accessKeyId: S3_TEST_ACCESS_KEY,
    secretAccessKey: S3_TEST_SECRET_KEY,
    manageBucket: true,
    corsOrigins: [SITE],
  });
}

async function publishFrom(storage: S3Storage, imageBaseUrl: string): Promise<Product> {
  const world = await createWorld();
  try {
    await world.scrape([makeRaw("a")]);
    await world.mirrorBatch({ storage });
    const { body } = await world.api({ imageBaseUrl })("/v1/products/shop:a");
    return productResponseSchema.parse(body).product;
  } finally {
    await world.drop();
  }
}

async function expectPicture(url: string): Promise<void> {
  const response = await fetch(url, { headers: { origin: SITE } });
  expect(response.status, url).toBe(200);
  expect(response.headers.get("access-control-allow-origin")).toMatch(/^(?:\*|https:\/\/floorfable\.test)$/u);
  expect(response.headers.get("content-type")).toBe("image/webp");
  expect(response.headers.get("cache-control")).toContain("immutable");
  expect(sniffImage(Buffer.from(await response.arrayBuffer()))).toBe("image/webp");
}

it.skipIf(endpoint === "")("serves mirrored pictures to other sites from a real S3 store", async () => {
  const bucket = `catalog-test-${randomUUID()}`;
  const storage = openBucket(bucket);
  await storage.prepareBucket();
  await storage.prepareBucket();
  const { images } = await publishFrom(storage, `${endpoint}/${bucket}`);
  storage.close();
  expect(images).toHaveLength(1);
  await inTurn(
    images.flatMap(({ url, thumbnailUrl }) => [url, thumbnailUrl]),
    expectPicture,
  );
  const list = await fetch(`${endpoint}/${bucket}`);
  expect(list.status).toBe(403);
});
