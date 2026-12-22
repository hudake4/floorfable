import { createServer } from "node:http";
import type { IncomingMessage, Server } from "node:http";

import type { Logger } from "./log.ts";

const MAX_BODY_BYTES = 16 * 1024;

async function readBody(request: IncomingMessage): Promise<Buffer | null> {
  const chunks: Buffer[] = [];
  let size = 0;
  for await (const chunk of request) {
    size += (chunk as Buffer).length;
    if (size > MAX_BODY_BYTES) {
      return null;
    }
    chunks.push(chunk as Buffer);
  }
  return Buffer.concat(chunks);
}

/** Stops taking requests and waits for the ones under way, but not forever. */
export async function closeServer(server: Server, graceMs = 10_000) {
  const closed = new Promise<void>((resolve) => server.close(() => resolve()));
  server.closeIdleConnections();
  const giveUp = setTimeout(() => server.closeAllConnections(), graceMs);
  await closed;
  clearTimeout(giveUp);
}

/** Connects the API, which speaks in standard requests and responses, to Node's HTTP server. */
export async function startServer(
  handler: (request: Request) => Promise<Response>,
  options: { host: string; port: number; log: Logger },
): Promise<Server> {
  const server = createServer(async (incoming, outgoing) => {
    try {
      const headers = new Headers();
      for (const [name, value] of Object.entries(incoming.headers)) {
        if (value !== undefined) {
          headers.set(name, Array.isArray(value) ? value.join(", ") : value);
        }
      }
      const method = incoming.method ?? "GET";
      const hasBody = method !== "GET" && method !== "HEAD";
      const body = hasBody ? await readBody(incoming) : undefined;
      if (body === null) {
        outgoing
          .writeHead(413, { "content-type": "application/json" })
          .end(JSON.stringify({ error: "That request is too big." }));
        return;
      }
      const request = new Request(new URL(incoming.url ?? "/", `http://${incoming.headers.host ?? "localhost"}`), {
        method,
        headers,
        body: body && body.length > 0 ? new Uint8Array(body) : undefined,
      });
      const response = await handler(request);
      outgoing.writeHead(response.status, Object.fromEntries(response.headers));
      outgoing.end(method === "HEAD" ? undefined : Buffer.from(await response.arrayBuffer()));
    } catch (error) {
      options.log.error(
        `Couldn't answer ${incoming.method} ${incoming.url}: ${error instanceof Error ? error.message : error}`,
      );
      if (!outgoing.headersSent) {
        outgoing.writeHead(500, { "content-type": "application/json" });
      }
      outgoing.end(JSON.stringify({ error: "Something went wrong." }));
    }
  });

  return new Promise((resolve, reject) => {
    server.once("error", reject);
    server.listen(options.port, options.host, () => {
      server.off("error", reject);
      resolve(server);
    });
  });
}
