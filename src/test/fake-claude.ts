import { once } from "node:events";
import { mkdtemp, rm } from "node:fs/promises";
import { createServer } from "node:http";
import type { IncomingMessage, Server, ServerResponse } from "node:http";
import { tmpdir } from "node:os";
import path from "node:path";
import { text } from "node:stream/consumers";

import { afterAll, afterEach, beforeAll, beforeEach, vi } from "vitest";
import { z } from "zod";

const contentBlockSchema = z.object({
  type: z.string(),
  text: z.string().optional(),
  source: z.object({ media_type: z.string() }).optional(),
});
const systemBlockSchema = z.object({ cache_control: z.object({ type: z.string() }) });
const messageSchema = z.object({ content: z.array(contentBlockSchema) });

const sentRequestSchema = z.object({
  model: z.string(),
  system: z.array(systemBlockSchema),
  messages: z.array(messageSchema),
  output_config: z.object({ format: z.object({ type: z.string() }) }),
});

type SentRequest = z.infer<typeof sentRequestSchema>;
type FakeReply = { status?: number; error?: { type: string; message: string }; text?: string; stop?: string };
type FakeClaude = { requests: SentRequest[]; reply: FakeReply };

export function fakeClaude(): FakeClaude {
  const claude: FakeClaude = { requests: [], reply: {} };
  const api = createServer((request, response) => {
    void answer(claude, request, response);
  });
  let cacheFolder = "";

  beforeAll(async () => {
    api.listen(0, "127.0.0.1");
    await once(api, "listening");
    vi.stubEnv("ANTHROPIC_BASE_URL", `http://127.0.0.1:${portOf(api)}`);
    vi.stubEnv("ANTHROPIC_API_KEY", "test-key");
    vi.spyOn(console, "error").mockReturnValue();
    vi.spyOn(console, "info").mockReturnValue();
  });

  beforeEach(async () => {
    cacheFolder = await mkdtemp(path.join(tmpdir(), "floorfable-"));
    vi.stubEnv("FLOORFABLE_CACHE_DIR", cacheFolder);
    claude.requests = [];
    claude.reply = {};
  });

  afterEach(async () => rm(cacheFolder, { recursive: true }));

  afterAll(() => {
    api.close();
    vi.unstubAllEnvs();
    vi.restoreAllMocks();
  });

  return claude;
}

async function answer(claude: FakeClaude, request: IncomingMessage, response: ServerResponse): Promise<void> {
  const body = await text(request);
  claude.requests.push(sentRequestSchema.parse(JSON.parse(body)));
  const { status, error } = claude.reply;
  if (status === undefined) {
    response.writeHead(200, { "content-type": "text/event-stream" });
    response.end(toEventStream(claude.reply));
  } else {
    response.writeHead(status, { "content-type": "application/json", "x-should-retry": "false" });
    response.end(JSON.stringify({ type: "error", error }));
  }
}

function toEventStream({ text: reply = "", stop = "end_turn" }: FakeReply): string {
  const usage = { input_tokens: 10, output_tokens: 20 };
  const message = {
    id: "msg_1",
    type: "message",
    role: "assistant",
    model: "claude-opus-5-6",
    content: [],
    stop_reason: null,
    stop_sequence: null,
    usage,
  };
  const events = [
    { type: "message_start", message },
    { type: "content_block_start", index: 0, content_block: { type: "text", text: "" } },
    { type: "content_block_delta", index: 0, delta: { type: "text_delta", text: reply } },
    { type: "content_block_stop", index: 0 },
    { type: "message_delta", delta: { stop_reason: stop, stop_sequence: null }, usage },
    { type: "message_stop" },
  ];
  return events.map((event) => `event: ${event.type}\ndata: ${JSON.stringify(event)}\n\n`).join("");
}

function portOf(server: Server): number {
  const address = server.address();
  if (address === null || typeof address === "string") {
    throw new Error("The fake Claude server isn't listening on a port.");
  }
  return address.port;
}
