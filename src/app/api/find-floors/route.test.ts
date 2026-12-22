import sharp from "sharp";
import { beforeAll, describe, expect, it } from "vitest";

import { errorReplySchema, findFloorsReplySchema } from "../../../lib/api-replies.ts";
import { MAX_PAGES } from "../../../lib/floors.ts";
import { itemAt } from "../../../lib/item-at.ts";
import { newUser, tempAccounts } from "../../../test/accounts.ts";
import { fakeClaude } from "../../../test/fake-claude.ts";
import { POST } from "./route.ts";

const claude = fakeClaude();
tempAccounts();

let cookie = "";

const drawing = { create: { width: 400, height: 400, channels: 3 as const, background: "#000" } };

async function page() {
  const picture = await sharp({ create: { width: 1000, height: 800, channels: 3, background: "#fff" } })
    .composite([{ input: drawing, left: 400, top: 200 }])
    .png()
    .toBuffer();
  return new File([new Uint8Array(picture)], "page.png", { type: "image/png" });
}

async function post(pages: File[], headers: Record<string, string> = {}) {
  const body = new FormData();
  for (const file of pages) {
    body.append("page", file);
  }
  return POST(
    new Request("http://localhost/api/find-floors", { method: "POST", body, headers: { cookie, ...headers } }),
  );
}

async function search(pages: File[]) {
  const response = await post(pages);
  const reply = findFloorsReplySchema.parse(await response.json());
  return { status: response.status, floors: reply.floors };
}

async function expectRefusal(status: number, pages: File[], headers: Record<string, string> = {}) {
  const response = await post(pages, headers);
  const reply = errorReplySchema.parse(await response.json());

  expect(response.status).toBe(status);
  expect(reply.error).not.toBe("");
}

const found = (...floors: object[]) => ({ text: JSON.stringify({ floors }) });

describe("POST /api/find-floors", () => {
  beforeAll(async () => {
    ({ cookie } = await newUser("reader@example.com"));
  });

  it("returns each floor's place on the whole page, though blank borders weren't sent", async () => {
    claude.reply = found({ name: " MAIN LEVEL ", page: 2, box: [8, 8, 408, 408] });
    const { status, floors } = await search([await page(), await page()]);

    expect(status).toBe(200);
    expect(floors).toHaveLength(1);

    const [floor] = floors;

    expect(floor).toMatchObject({ name: "Main level", page: 1 });

    const { left, top, right, bottom } = itemAt(floors, 0).box;

    expect([left, top, right, bottom].map((edge) => Number(edge.toFixed(3)))).toStrictEqual([
      0.385, 0.235, 0.815, 0.765,
    ]);

    const sent = itemAt(claude.requests, 0);
    const { content } = itemAt(sent.messages, 0);

    expect(sent.model).toBe("claude-haiku-5-5");
    expect(content.map(({ type }) => type)).toStrictEqual(["text", "image", "text", "image", "text"]);
    expect(content[2]?.text).toBe("Page 2, 416 by 416 pixels:");
  });

  it("drops boxes that make no sense", async () => {
    claude.reply = found(
      { name: "Wrong page", page: 7, box: [8, 8, 408, 408] },
      { name: "Missing number", page: 1, box: [8, 8, 408] },
      { name: "Backwards", page: 1, box: [408, 408, 8, 8] },
      { name: "Speck", page: 1, box: [8, 8, 20, 20] },
      { name: "", page: 1, box: [8, 8, 408, 408] },
    );
    const { floors } = await search([await page()]);

    expect(floors.map(({ name }) => name)).toStrictEqual(["Floor plan"]);
  });

  it("pays for the same document only once", async () => {
    claude.reply = found({ name: "Main level", page: 1, box: [8, 8, 408, 408] });
    const first = await search([await page()]);

    await expect(search([await page()])).resolves.toStrictEqual(first);
    expect(claude.requests).toHaveLength(1);
  });

  it("never calls Claude for bad uploads, visitors or requests from other sites", async () => {
    const one = await page();

    await expectRefusal(400, []);
    await expectRefusal(415, [new File(["hello"], "page.png")]);
    await expectRefusal(
      413,
      Array.from({ length: MAX_PAGES + 1 }, () => one),
    );
    await expectRefusal(401, [one], { cookie: "" });
    await expectRefusal(403, [one], { "sec-fetch-site": "cross-site" });

    expect(claude.requests).toHaveLength(0);
  });
});
