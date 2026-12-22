import { once } from "node:events";
import { createServer } from "node:http";
import type { Server } from "node:http";

import { exportJWK, generateKeyPair, SignJWT } from "jose";
import { afterAll, beforeAll, vi } from "vitest";

type Profile = { sub: string; email: string; email_verified: boolean; name: string };
type FakePocketId = { profile: Profile; nonce: string; sendsIdToken: boolean };
type Keys = Awaited<ReturnType<typeof generateKeyPair>>;

const CLIENT_ID = "floorfable";
const ALGORITHM = "RS256";

export function fakePocketId(): FakePocketId {
  const pocketId: FakePocketId = {
    profile: { sub: "1", email: "", email_verified: true, name: "Tester" },
    nonce: "",
    sendsIdToken: true,
  };
  const keys = generateKeyPair(ALGORITHM);
  const server = createServer((request, response) => {
    void (async () => {
      const reply = await replyTo(request.url ?? "", addressOf(server), pocketId, await keys);
      response.writeHead(200, { "content-type": "application/json" });
      response.end(JSON.stringify(reply));
    })();
  });

  beforeAll(async () => {
    server.listen(0, "127.0.0.1");
    await once(server, "listening");
    vi.stubEnv("POCKET_ID_URL", addressOf(server));
    vi.stubEnv("POCKET_ID_CLIENT_ID", CLIENT_ID);
    vi.stubEnv("POCKET_ID_CLIENT_SECRET", "secret");
  });

  afterAll(() => {
    server.close();
  });

  return pocketId;
}

async function replyTo(url: string, address: string, pocketId: FakePocketId, keys: Keys): Promise<object> {
  if (url.startsWith("/.well-known")) {
    return {
      issuer: address,
      authorization_endpoint: `${address}/authorize`,
      token_endpoint: `${address}/token`,
      userinfo_endpoint: `${address}/userinfo`,
      jwks_uri: `${address}/jwks`,
      id_token_signing_alg_values_supported: [ALGORITHM],
    };
  }
  if (url === "/jwks") {
    return { keys: [{ ...(await exportJWK(keys.publicKey)), kid: "test", alg: ALGORITHM }] };
  }
  if (url === "/userinfo") {
    return pocketId.profile;
  }
  const tokens = { access_token: "token", token_type: "Bearer" };
  return pocketId.sendsIdToken ? { ...tokens, id_token: await signIdToken(address, pocketId, keys) } : tokens;
}

async function signIdToken(address: string, { profile, nonce }: FakePocketId, keys: Keys): Promise<string> {
  return new SignJWT({ ...profile, nonce })
    .setProtectedHeader({ alg: ALGORITHM, kid: "test" })
    .setIssuer(address)
    .setAudience(CLIENT_ID)
    .setIssuedAt()
    .setExpirationTime("5m")
    .sign(keys.privateKey);
}

function addressOf(server: Server): string {
  const address = server.address();
  if (address === null || typeof address === "string") {
    throw new Error("The fake Pocket ID isn't listening on a port.");
  }
  return `http://127.0.0.1:${address.port}`;
}
