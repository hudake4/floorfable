import { once } from "node:events";
import { createServer } from "node:http";
import type { IncomingMessage, Server, ServerResponse } from "node:http";

import { collectBytes } from "./collect-bytes.ts";
import type { Logger } from "./log.ts";
import { message } from "./message.ts";

type Handler = (request: Request) => Promise<Response>;

const MAX_BODY_BYTES = 16 * 1024;
const JSON_HEADERS = { "content-type": "application/json" };

export async function closeServer(server: Server, graceMs = 10_000): Promise<void> {
  const closed = once(server, "close");
  server.close();
  server.closeIdleConnections();
  const giveUp = setTimeout(() => {
    server.closeAllConnections();
  }, graceMs);
  await closed;
  clearTimeout(giveUp);
}

export async function startServer(
  handler: Handler,
  { host, port, log }: { host: string; port: number; log: Logger },
): Promise<Server> {
  const server = createServer((incoming, outgoing) => {
    void answer(handler, incoming, outgoing, log);
  });
  server.listen(port, host);
  await once(server, "listening");
  return server;
}

async function answer(
  handler: Handler,
  incoming: IncomingMessage,
  outgoing: ServerResponse,
  log: Logger,
): Promise<void> {
  try {
    const request = await toRequest(incoming);
    if (request === null) {
      outgoing.writeHead(413, JSON_HEADERS).end(JSON.stringify({ error: "That request is too big." }));
      return;
    }
    const response = await handler(request);
    const body = Buffer.from(await response.arrayBuffer());
    outgoing.writeHead(response.status, Object.fromEntries(response.headers));
    outgoing.end(incoming.method === "HEAD" ? undefined : body);
  } catch (error) {
    log.error(`Couldn't answer ${incoming.method ?? ""} ${incoming.url ?? ""}: ${message(error)}`);
    if (!outgoing.headersSent) {
      outgoing.writeHead(500, JSON_HEADERS);
    }
    outgoing.end(JSON.stringify({ error: "Something went wrong." }));
  }
}

async function toRequest(incoming: IncomingMessage): Promise<Request | null> {
  const { method = "GET", url = "/", headers } = incoming;
  const mayHaveBody = method !== "GET" && method !== "HEAD";
  const body = mayHaveBody ? await readBody(incoming) : Buffer.alloc(0);
  if (body === null) {
    return null;
  }
  return new Request(new URL(url, `http://${headers.host ?? "localhost"}`), {
    method,
    headers: toHeaders(headers),
    ...(body.length > 0 ? { body: new Uint8Array(body) } : {}),
  });
}

function toHeaders(incoming: IncomingMessage["headers"]): Headers {
  const headers = new Headers();
  for (const [name, value] of Object.entries(incoming)) {
    if (value !== undefined) {
      headers.set(name, Array.isArray(value) ? value.join(", ") : value);
    }
  }
  return headers;
}

async function readBody(incoming: IncomingMessage): Promise<Buffer | null> {
  return collectBytes(incoming.iterator({ destroyOnReturn: false }), MAX_BODY_BYTES);
}
