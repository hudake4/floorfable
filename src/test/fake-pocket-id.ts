import { once } from "node:events";
import { createServer } from "node:http";
import type { Server } from "node:http";

import { afterAll, beforeAll, vi } from "vitest";

type Profile = { sub: string; email: string; email_verified: boolean; name: string };
type FakePocketId = { profile: Profile };

export function fakePocketId(): FakePocketId {
  const pocketId: FakePocketId = { profile: { sub: "1", email: "", email_verified: true, name: "Tester" } };
  const server = createServer(({ url = "" }, response) => {
    response.writeHead(200, { "content-type": "application/json" });
    response.end(JSON.stringify(replyTo(url, addressOf(server), pocketId.profile)));
  });

  beforeAll(async () => {
    server.listen(0, "127.0.0.1");
    await once(server, "listening");
    vi.stubEnv("POCKET_ID_URL", addressOf(server));
    vi.stubEnv("POCKET_ID_CLIENT_ID", "floorfable");
    vi.stubEnv("POCKET_ID_CLIENT_SECRET", "secret");
  });

  afterAll(() => {
    server.close();
  });

  return pocketId;
}

function replyTo(url: string, address: string, profile: Profile): object {
  if (url.startsWith("/.well-known")) {
    return {
      issuer: address,
      authorization_endpoint: `${address}/authorize`,
      token_endpoint: `${address}/token`,
      userinfo_endpoint: `${address}/userinfo`,
    };
  }
  return url === "/token" ? { access_token: "token", token_type: "Bearer" } : { ...profile, id: profile.sub };
}

function addressOf(server: Server): string {
  const address = server.address();
  if (address === null || typeof address === "string") {
    throw new Error("The fake Pocket ID isn't listening on a port.");
  }
  return `http://127.0.0.1:${address.port}`;
}
