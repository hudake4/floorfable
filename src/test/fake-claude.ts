import { mkdtemp, rm } from "node:fs/promises";
import { createServer, type Server } from "node:http";
import type { AddressInfo } from "node:net";
import { tmpdir } from "node:os";
import path from "node:path";
import { afterAll, afterEach, beforeAll, beforeEach, vi } from "vitest";

type Reply = { status?: number; error?: object; text?: string; stop?: string };

/** Stands in for the Anthropic API, so tests need no key and cost nothing. Call it once at the top of a test file. */
export function fakeClaude() {
  const claude = { requests: [] as any[], reply: {} as Reply };
  let api: Server;
  let cache: string;

  beforeAll(async () => {
    api = createServer(async (req, res) => {
      let body = "";
      for await (const chunk of req) body += chunk;
      claude.requests.push(JSON.parse(body));
      if (claude.reply.status) {
        res.writeHead(claude.reply.status, { "content-type": "application/json", "x-should-retry": "false" });
        return res.end(JSON.stringify({ type: "error", error: claude.reply.error }));
      }
      res.writeHead(200, { "content-type": "text/event-stream" });
      const send = (data: { type: string } & Record<string, unknown>) => res.write(`event: ${data.type}\ndata: ${JSON.stringify(data)}\n\n`);
      const usage = { input_tokens: 10, output_tokens: 20 };
      send({ type: "message_start", message: { id: "msg_1", type: "message", role: "assistant", model: "claude-opus-5-6", content: [], stop_reason: null, stop_sequence: null, usage } });
      send({ type: "content_block_start", index: 0, content_block: { type: "text", text: "" } });
      send({ type: "content_block_delta", index: 0, delta: { type: "text_delta", text: claude.reply.text ?? "" } });
      send({ type: "content_block_stop", index: 0 });
      send({ type: "message_delta", delta: { stop_reason: claude.reply.stop ?? "end_turn", stop_sequence: null }, usage });
      send({ type: "message_stop" });
      res.end();
    });
    await new Promise<void>((done) => api.listen(0, "127.0.0.1", done));
    vi.stubEnv("ANTHROPIC_BASE_URL", `http://127.0.0.1:${(api.address() as AddressInfo).port}`);
    vi.stubEnv("ANTHROPIC_API_KEY", "test-key");
    vi.spyOn(console, "error").mockImplementation(() => {});
    vi.spyOn(console, "log").mockImplementation(() => {});
  });

  afterAll(() => {
    api.close();
    vi.unstubAllEnvs();
    vi.restoreAllMocks();
  });

  beforeEach(async () => {
    cache = await mkdtemp(path.join(tmpdir(), "floorfable-"));
    vi.stubEnv("FLOORFABLE_CACHE_DIR", cache);
    claude.requests = [];
    claude.reply = {};
  });

  afterEach(() => rm(cache, { recursive: true }));

  return claude;
}
