import sharp from "sharp";
import { describe, expect, it } from "vitest";
import { MAX_PAGES } from "../../../lib/floors.ts";
import { fakeClaude } from "../../../test/fake-claude.ts";
import { POST } from "./route.ts";

const claude = fakeClaude();

/** A white 1000 x 800 page whose drawing fills x 400 to 800 and y 200 to 600. */
const drawing = { create: { width: 400, height: 400, channels: 3 as const, background: "#000" } };
const page = async () =>
  new File(
    [new Uint8Array(await sharp({ create: { width: 1000, height: 800, channels: 3, background: "#fff" } }).composite([{ input: drawing, left: 400, top: 200 }]).png().toBuffer())],
    "page.png",
    { type: "image/png" },
  );

async function search(pages: File[], headers: Record<string, string> = {}) {
  const body = new FormData();
  for (const file of pages) body.append("page", file);
  const response = await POST(new Request("http://localhost/api/find-floors", { method: "POST", body, headers }));
  return { status: response.status, body: await response.json() };
}

const found = (...floors: object[]) => ({ text: JSON.stringify({ floors }) });

describe("POST /api/find-floors", () => {
  it("returns each floor's place on the whole page, though blank borders weren't sent", async () => {
    // The part sent starts 8 pixels before the drawing.
    claude.reply = found({ name: " MAIN LEVEL ", page: 2, box: [8, 8, 408, 408] });
    const { status, body } = await search([await page(), await page()]);
    expect(status).toBe(200);
    expect(body.floors).toHaveLength(1);
    expect(body.floors[0]).toMatchObject({ name: "Main level", page: 1 });
    const { left, top, right, bottom } = body.floors[0].box;
    expect([left, top, right, bottom].map((v) => Number(v.toFixed(3)))).toEqual([0.385, 0.235, 0.815, 0.765]);

    const [sent] = claude.requests;
    expect(sent.model).toBe("claude-haiku-5-5");
    expect(sent.messages[0].content.map((c: { type: string }) => c.type)).toEqual(["text", "image", "text", "image", "text"]);
    expect(sent.messages[0].content[2].text).toBe("Page 2, 416 by 416 pixels:");
  });

  it("drops boxes that make no sense", async () => {
    claude.reply = found(
      { name: "Wrong page", page: 7, box: [8, 8, 408, 408] },
      { name: "Missing number", page: 1, box: [8, 8, 408] },
      { name: "Backwards", page: 1, box: [408, 408, 8, 8] },
      { name: "Speck", page: 1, box: [8, 8, 20, 20] },
      { name: "", page: 1, box: [8, 8, 408, 408] },
    );
    const { body } = await search([await page()]);
    expect(body.floors.map((f: { name: string }) => f.name)).toEqual(["Floor plan"]);
  });

  it("pays for the same document only once", async () => {
    claude.reply = found({ name: "Main level", page: 1, box: [8, 8, 408, 408] });
    const first = await search([await page()]);
    expect(await search([await page()])).toEqual(first);
    expect(claude.requests).toHaveLength(1);
  });

  it("never calls Claude for bad uploads or requests from other sites", async () => {
    const one = await page();
    expect((await search([])).status).toBe(400);
    expect((await search([new File(["hello"], "page.png")])).status).toBe(415);
    expect((await search(Array(MAX_PAGES + 1).fill(one))).status).toBe(413);
    expect((await search([one], { "sec-fetch-site": "cross-site" })).status).toBe(403);
    expect(claude.requests).toHaveLength(0);
  });
});
