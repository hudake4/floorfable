import { readFile } from "node:fs/promises";
import { describe, expect, it } from "vitest";
import type { Reply } from "../../../lib/plan/schema.ts";
import { SAMPLE_IMAGE } from "../../../lib/sample.ts";
import { fakeClaude } from "../../../test/fake-claude.ts";
import { POST } from "./route.ts";

const claude = fakeClaude();

/** A one-room reply. The second door is missing a number, so it should be dropped. */
const oneRoom: Reply = {
  problem: null,
  measurements: [{ meters: 4, line: [10, 5, 410, 5] }],
  guessed_width: null,
  outer_walls: [[10, 10, 410, 10, 20], [410, 10, 410, 310, 20], [410, 310, 10, 310, 20], [10, 310, 10, 10, 20]],
  inner_walls: [],
  doors: [[100, 310, 190, 310], [5, 5, 5]],
  windows: [[100, 10, 200, 10]],
  passages: [],
  rooms: [{ name: "Studio", kind: "living", outline: [10, 10, 410, 10, 410, 310, 10, 310] }],
  notes: [],
};

async function upload(file?: File, headers: Record<string, string> = {}, again = false) {
  const body = new FormData();
  if (again) body.set("again", "yes");
  if (file) body.set("plan", file);
  const response = await POST(new Request("http://localhost/api/read-plan", { method: "POST", body, headers }));
  return { status: response.status, body: await response.json() };
}

const sampleFile = async () => new File([new Uint8Array(await readFile(`public${SAMPLE_IMAGE.src}`))], "plan.png", { type: "image/png" });

describe("POST /api/read-plan", () => {
  it("sends the picture to Claude and returns the plan", async () => {
    claude.reply = { text: JSON.stringify(oneRoom) };
    const result = await upload(await sampleFile());
    expect(result.status).toBe(200);
    expect(result.body.image).toEqual({ width: 1500, height: 1160 });
    // Positions come back relative to the whole picture, not the part Claude was sent.
    const { plan } = result.body;
    const { x, y } = plan.walls[0].start;
    expect(x).toBeGreaterThan(20);
    expect(plan.walls[0]).toEqual({ start: { x, y }, end: { x: x + 400, y }, thickness: 20, exterior: true });
    expect(plan.openings.map((o: { kind: string }) => o.kind)).toEqual(["door", "window"]);
    expect(plan.rooms[0].corners[2]).toEqual({ x: x + 400, y: y + 300 });

    const [sent] = claude.requests;
    expect(sent.model).toBe("claude-sonnet-5-6");
    expect(sent.output_config.format.type).toBe("json_schema");
    expect(sent.messages[0].content[0].source.media_type).toBe("image/png");
    expect(sent.messages[0].content[1].text).toMatch(/is 1\d{3} by \d{3} pixels/);
    expect(sent.system[0].cache_control).toEqual({ type: "ephemeral" });
  });

  it("pays for the same picture only once, unless asked to read it again", async () => {
    claude.reply = { text: JSON.stringify(oneRoom) };
    const first = await upload(await sampleFile());
    expect(await upload(await sampleFile())).toEqual(first);
    expect(claude.requests).toHaveLength(1);
    await upload(await sampleFile(), {}, true);
    expect(claude.requests.map((r) => r.model)).toEqual(["claude-sonnet-5-6", "claude-opus-5-6"]);
  });

  it("takes one more careful look when doors and windows match no wall", async () => {
    claude.reply = { text: JSON.stringify({ ...oneRoom, doors: [[100, 150, 190, 150]] }) };
    expect((await upload(await sampleFile())).status).toBe(200);
    expect(claude.requests.map((r) => r.model)).toEqual(["claude-sonnet-5-6", "claude-opus-5-6"]);
  });

  it("doesn't pay for a second look at something that isn't a floor plan", async () => {
    claude.reply = { text: JSON.stringify({ ...oneRoom, problem: "This is a photo of a cat.", outer_walls: [], doors: [], windows: [], rooms: [] }) };
    expect((await upload(await sampleFile())).body.plan.problem).toBe("This is a photo of a cat.");
    expect(claude.requests).toHaveLength(1);
  });

  it("doesn't save readings that failed", async () => {
    claude.reply = { stop: "refusal" };
    await upload(await sampleFile());
    claude.reply = { text: JSON.stringify(oneRoom) };
    expect((await upload(await sampleFile())).status).toBe(200);
  });

  it("asks once more when the output doesn't fit the schema, then gives up", async () => {
    claude.reply = { stop: "schema_enforcement_failed", text: "{}" };
    const result = await upload(await sampleFile());
    expect(claude.requests).toHaveLength(2);
    expect(result).toEqual({ status: 502, body: { error: "The plan came back incomplete. Try again." } });
  });

  it("rejects JSON that doesn't fit the schema", async () => {
    claude.reply = { text: '{"outer_walls": "none"}' };
    expect((await upload(await sampleFile())).status).toBe(502);
  });

  it.each([
    [{ stop: "refusal" }, 422, "declined"],
    [{ stop: "max_tokens", text: '{"problem": nu' }, 422, "too detailed"],
    [{ status: 401, error: { type: "authentication_error", message: "invalid x-api-key" } }, 500, "API key"],
    [{ status: 429, error: { type: "rate_limit_error", message: "slow down" } }, 429, "Wait a minute"],
    [{ status: 400, error: { type: "invalid_request_error", message: "Your credit balance is too low" } }, 502, "credit balance"],
  ])("explains the problem for %o", async (next, status, words) => {
    claude.reply = next;
    const result = await upload(await sampleFile());
    expect(result.status).toBe(status);
    expect(result.body.error).toContain(words);
  });

  it("never calls Claude for bad uploads or claude.requests from other sites", async () => {
    expect((await upload()).status).toBe(400);
    expect((await upload(new File(["hello"], "plan.png", { type: "image/png" }))).status).toBe(415);
    expect((await upload(await sampleFile(), { "sec-fetch-site": "cross-site" })).status).toBe(403);
    expect(claude.requests).toHaveLength(0);
  });
});
