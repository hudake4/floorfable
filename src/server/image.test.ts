import sharp from "sharp";
import { describe, expect, it } from "vitest";

import { fitForClaude, prepareImage } from "./image.ts";

const blank = (width: number, height: number) => sharp({ create: { width, height, channels: 3, background: "#fff" } });

describe("fitForClaude", () => {
  it("leaves pictures within the limits alone", () => {
    expect(fitForClaude({ width: 1500, height: 1160 })).toStrictEqual({ width: 1500, height: 1160 });
  });

  it.each([
    [4000, 3000],
    [3000, 4000],
    [8000, 900],
    [2576, 2576],
  ])("shrinks %i x %i to fit, keeping its shape", (width, height) => {
    const size = fitForClaude({ width, height });
    const [across, down] = [Math.ceil(size.width / 28), Math.ceil(size.height / 28)];

    expect(across * down).toBeLessThanOrEqual(4784);
    expect(Math.max(across, down) * 28).toBeLessThanOrEqual(2576);
    expect(size.width / size.height).toBeCloseTo(width / height, 1);
  });
});

describe("prepareImage", () => {
  it("turns phone photos the right way up", async () => {
    const sideways = await blank(400, 200).withMetadata({ orientation: 6 }).jpeg().toBuffer();
    const image = await prepareImage(sideways);
    const sent = await sharp(Buffer.from(image.data, "base64")).metadata();

    expect([image.width, image.height]).toStrictEqual([200, 400]);
    expect([sent.width, sent.height]).toStrictEqual([200, 400]);
  });

  it("cuts off blank borders and remembers where the plan was", async () => {
    const plan = await blank(400, 300)
      .composite([
        { input: { create: { width: 380, height: 280, channels: 3, background: "#000" } }, left: 10, top: 10 },
      ])
      .png()
      .toBuffer();
    const page = await blank(1000, 800)
      .composite([{ input: plan, left: 300, top: 200 }])
      .png()
      .toBuffer();
    const image = await prepareImage(page);

    expect(image.width).toBeLessThan(420);
    expect(image.full).toStrictEqual({ width: 1000, height: 800 });

    const seen = await sharp(Buffer.from(image.data, "base64"))
      .extract({ left: 310 - image.offset.x, top: 210 - image.offset.y, width: 1, height: 1 })
      .raw()
      .toBuffer();

    expect(seen[0]).toBe(0);

    const before = await sharp(Buffer.from(image.data, "base64"))
      .extract({ left: 309 - image.offset.x, top: 209 - image.offset.y, width: 1, height: 1 })
      .raw()
      .toBuffer();

    expect(before[0]).toBe(255);
  });

  it("copes with a blank picture", async () => {
    const image = await prepareImage(await blank(300, 200).png().toBuffer());

    expect([image.width, image.height, image.offset]).toStrictEqual([300, 200, { x: 0, y: 0 }]);
  });

  it("refuses files that aren't supported pictures", async () => {
    await expect(prepareImage(new TextEncoder().encode("not a picture"))).rejects.toThrow("JPG, PNG, WebP or GIF");
    await expect(
      prepareImage(new TextEncoder().encode('<svg xmlns="http://www.w3.org/2000/svg" width="9" height="9"/>')),
    ).rejects.toThrow("JPG, PNG, WebP or GIF");
  });
});
