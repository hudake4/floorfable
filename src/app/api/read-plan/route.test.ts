import { readFile } from "node:fs/promises";

import { beforeAll, describe, expect, it } from "vitest";

import { errorReplySchema, readPlanReplySchema } from "../../../lib/api-replies.ts";
import { itemAt } from "../../../lib/item-at.ts";
import { SAMPLE_IMAGE } from "../../../lib/sample.ts";
import type { Reply } from "../../../server/reply.ts";
import { newUser, tempAccounts } from "../../../test/accounts.ts";
import { fakeClaude } from "../../../test/fake-claude.ts";
import { POST } from "./route.ts";

const claude = fakeClaude();
tempAccounts();

let cookie = "";

const oneRoom: Reply = {
  problem: null,
  measurements: [{ meters: 4, line: [10, 5, 410, 5] }],
  guessed_width: null,
  outer_walls: [
    [10, 10, 410, 10, 20],
    [410, 10, 410, 310, 20],
    [410, 310, 10, 310, 20],
    [10, 310, 10, 10, 20],
  ],
  inner_walls: [],
  doors: [
    [100, 310, 190, 310],
    [5, 5, 5],
  ],
  windows: [[100, 10, 200, 10]],
  passages: [],
  rooms: [{ name: "Studio", kind: "living", outline: [10, 10, 410, 10, 410, 310, 10, 310] }],
  notes: [],
};

type UploadOptions = { headers?: Record<string, string>; again?: boolean };

async function post(file: File | null, { headers = {}, again = false }: UploadOptions = {}) {
  const body = new FormData();
  if (again) {
    body.set("again", "yes");
  }
  if (file) {
    body.set("plan", file);
  }
  return POST(new Request("http://localhost/api/read-plan", { method: "POST", body, headers: { cookie, ...headers } }));
}

async function sampleFile() {
  const picture = await readFile(`public${SAMPLE_IMAGE.src}`);
  return new File([new Uint8Array(picture)], "plan.png", { type: "image/png" });
}

async function upload(options?: UploadOptions) {
  const response = await post(await sampleFile(), options);
  const { plan, image } = readPlanReplySchema.parse(await response.json());
  return { status: response.status, plan, image };
}

async function uploadAndFail(file: File | null, options?: UploadOptions) {
  const response = await post(file, options);
  const { error } = errorReplySchema.parse(await response.json());
  return { status: response.status, error };
}

describe("POST /api/read-plan", () => {
  beforeAll(async () => {
    ({ cookie } = await newUser("reader@example.com"));
  });

  it("returns the plan with positions on the whole picture", async () => {
    claude.reply = { text: JSON.stringify(oneRoom) };
    const { status, plan, image } = await upload();

    expect(status).toBe(200);
    expect(image).toStrictEqual({ width: 1500, height: 1160 });

    const { x, y } = itemAt(plan.walls, 0).start;

    expect(x).toBeGreaterThan(20);
    expect(plan.walls[0]).toStrictEqual({ start: { x, y }, end: { x: x + 400, y }, thickness: 20, exterior: true });
    expect(plan.openings.map(({ kind }) => kind)).toStrictEqual(["door", "window"]);
    expect(plan.rooms[0]?.corners[2]).toStrictEqual({ x: x + 400, y: y + 300 });
  });

  it("sends the picture with the instructions, the schema and a cache marker", async () => {
    claude.reply = { text: JSON.stringify(oneRoom) };
    await upload();
    const sent = itemAt(claude.requests, 0);
    const { content } = itemAt(sent.messages, 0);

    expect(sent.model).toBe("claude-sonnet-5-6");
    expect(sent.output_config.format.type).toBe("json_schema");
    expect(content[0]?.source?.media_type).toBe("image/png");
    expect(content[1]?.text).toMatch(/is 1\d{3} by \d{3} pixels/u);
    expect(sent.system[0]?.cache_control).toStrictEqual({ type: "ephemeral" });
  });

  it("pays for the same picture only once, unless asked to read it again", async () => {
    claude.reply = { text: JSON.stringify(oneRoom) };
    const first = await upload();

    await expect(upload()).resolves.toStrictEqual(first);
    expect(claude.requests).toHaveLength(1);

    await upload({ again: true });

    expect(claude.requests.map(({ model }) => model)).toStrictEqual(["claude-sonnet-5-6", "claude-opus-5-6"]);
  });

  it("takes one more careful look when doors and windows match no wall", async () => {
    claude.reply = { text: JSON.stringify({ ...oneRoom, doors: [[100, 150, 190, 150]] }) };
    const { status } = await upload();

    expect(status).toBe(200);
    expect(claude.requests.map(({ model }) => model)).toStrictEqual(["claude-sonnet-5-6", "claude-opus-5-6"]);
  });

  it("doesn't pay for a second look at something that isn't a floor plan", async () => {
    claude.reply = {
      text: JSON.stringify({
        ...oneRoom,
        problem: "This is a photo of a cat.",
        outer_walls: [],
        doors: [],
        windows: [],
        rooms: [],
      }),
    };
    const { plan } = await upload();

    expect(plan.problem).toBe("This is a photo of a cat.");
    expect(claude.requests).toHaveLength(1);
  });

  it("doesn't save readings that failed", async () => {
    claude.reply = { stop: "refusal" };
    await uploadAndFail(await sampleFile());
    claude.reply = { text: JSON.stringify(oneRoom) };
    const { status } = await upload();

    expect(status).toBe(200);
  });

  it("asks once more when the output doesn't fit the schema, then gives up", async () => {
    claude.reply = { stop: "schema_enforcement_failed", text: "{}" };
    const result = await uploadAndFail(await sampleFile());

    expect(claude.requests).toHaveLength(2);
    expect(result).toStrictEqual({ status: 502, error: "The plan came back incomplete. Try again." });
  });

  it("rejects JSON that doesn't fit the schema", async () => {
    claude.reply = { text: '{"outer_walls": "none"}' };
    const { status } = await uploadAndFail(await sampleFile());

    expect(status).toBe(502);
  });

  it.each([
    [{ stop: "refusal" }, 422, "declined"],
    [{ stop: "max_tokens", text: '{"problem": nu' }, 422, "too detailed"],
    [{ status: 401, error: { type: "authentication_error", message: "invalid x-api-key" } }, 500, "API key"],
    [{ status: 429, error: { type: "rate_limit_error", message: "slow down" } }, 429, "Wait a minute"],
    [
      { status: 400, error: { type: "invalid_request_error", message: "Your credit balance is too low" } },
      502,
      "credit balance",
    ],
  ])("explains the problem for %o", async (next, status, words) => {
    claude.reply = next;
    const result = await uploadAndFail(await sampleFile());

    expect(result.status).toBe(status);
    expect(result.error).toContain(words);
  });

  it("never calls Claude for bad uploads, visitors or requests from other sites", async () => {
    const missing = await uploadAndFail(null);
    const unreadable = await uploadAndFail(new File(["hello"], "plan.png", { type: "image/png" }));
    const signedOut = await uploadAndFail(await sampleFile(), { headers: { cookie: "" } });
    const crossSite = await uploadAndFail(await sampleFile(), { headers: { "sec-fetch-site": "cross-site" } });

    expect([missing.status, unreadable.status, signedOut.status, crossSite.status]).toStrictEqual([400, 415, 401, 403]);
    expect(claude.requests).toHaveLength(0);
  });
});
