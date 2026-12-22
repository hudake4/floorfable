import { describe, expect, it } from "vitest";
import { recordFailure } from "../../../lib/auth.ts";
import { json, newUser, tempAccounts } from "../../../test/accounts.ts";
import { GET as listFables } from "../fables/route.ts";
import { POST as logIn } from "./login/route.ts";
import { POST as logOut } from "./logout/route.ts";
import { POST as signUp } from "./signup/route.ts";

tempAccounts();

const call = (route: typeof signUp, body: unknown, headers: Record<string, string> = {}, url = "http://localhost/api/auth/x") =>
  route(new Request(url, json(body, headers)));
const fablesFor = (cookie: string) => listFables(new Request("http://localhost/api/fables", { headers: { cookie } }));

describe("POST /api/auth/signup", () => {
  it("makes an account, signs in and sets a cookie scripts can't read", async () => {
    const { response, cookie } = await newUser("New@Example.com ");
    expect(response.status).toBe(201);
    expect((await response.json()).user).toMatchObject({ email: "new@example.com" });
    const header = response.headers.get("set-cookie")!;
    expect(header).toMatch(/HttpOnly/);
    expect(header).toMatch(/SameSite=Lax/);
    expect(header).not.toMatch(/Secure/);
    expect((await fablesFor(cookie)).status).toBe(200);
  });

  it("marks the cookie Secure over https", async () => {
    const response = await call(signUp, { email: "secure@example.com", password: "long enough" }, {}, "https://floorfable.test/api/auth/signup");
    expect(response.headers.get("set-cookie")).toMatch(/; Secure/);
  });

  it("explains what's wrong with the details", async () => {
    const attempt = async (body: unknown) => {
      const response = await call(signUp, body);
      return [response.status, (await response.json()).error];
    };
    expect(await attempt({ email: "not an email", password: "long enough" })).toEqual([400, "Enter a valid email address."]);
    expect(await attempt({ email: "a@example.com", password: "short" })).toEqual([400, "Use a password of at least 8 characters."]);
    expect(await attempt({ password: "long enough" })).toEqual([400, "Enter your email address."]);
    expect(await attempt({ email: "a@example.com", password: "x".repeat(201) })).toEqual([400, "That password is too long."]);
    expect((await call(signUp, "{")).status).toBe(400);
  });

  it("won't make a second account for the same email, whatever the capitals", async () => {
    await newUser("twice@example.com");
    const again = await newUser("TWICE@example.com");
    expect(again.response.status).toBe(409);
    expect(again.response.headers.get("set-cookie")).toBeNull();
  });
});

describe("POST /api/auth/login", () => {
  it("signs in with the right password", async () => {
    await newUser("login@example.com", "the right one");
    const response = await call(logIn, { email: "LOGIN@example.com", password: "the right one" });
    expect(response.status).toBe(200);
    const cookie = response.headers.get("set-cookie")!.split(";")[0]!;
    expect((await fablesFor(cookie)).status).toBe(200);
  });

  it("gives the same answer for a wrong password and an unknown email", async () => {
    await newUser("wrong@example.com", "the right one");
    const wrong = await call(logIn, { email: "wrong@example.com", password: "the wrong one" });
    const unknown = await call(logIn, { email: "nobody-here@example.com", password: "the wrong one" });
    expect([wrong.status, unknown.status]).toEqual([401, 401]);
    expect(await wrong.json()).toEqual(await unknown.json());
    expect(wrong.headers.get("set-cookie")).toBeNull();
  });

  it("stops accepting guesses after ten wrong passwords, even a right one", async () => {
    await newUser("guessed@example.com", "the right one");
    for (let i = 0; i < 10; i++) recordFailure("guessed@example.com");
    const response = await call(logIn, { email: "guessed@example.com", password: "the right one" });
    expect(response.status).toBe(429);
    expect((await response.json()).error).toContain("15 minutes");
  });
});

describe("POST /api/auth/logout", () => {
  it("ends the session on the server, not just in the browser", async () => {
    const { cookie } = await newUser("bye@example.com");
    const response = await logOut(new Request("http://localhost/api/auth/logout", { method: "POST", headers: { cookie } }));
    expect(response.status).toBe(204);
    expect(response.headers.get("set-cookie")).toMatch(/Expires=Thu, 01 Jan 1970/);
    // Anyone who kept a copy of the old cookie gets nowhere.
    expect((await fablesFor(cookie)).status).toBe(401);
  });

  it("leaves a person's other devices signed in", async () => {
    const first = await newUser("devices@example.com");
    const second = await call(logIn, { email: "devices@example.com", password: "correct horse battery" });
    const other = second.headers.get("set-cookie")!.split(";")[0]!;
    await logOut(new Request("http://localhost/x", { method: "POST", headers: { cookie: first.cookie } }));
    expect((await fablesFor(other)).status).toBe(200);
  });
});

describe("requests from other websites", () => {
  it("are refused, so a page can't sign someone in or out behind their back", async () => {
    const body = { email: "csrf@example.com", password: "long enough" };
    expect((await call(signUp, body, { "sec-fetch-site": "cross-site" })).status).toBe(403);
    expect((await call(logIn, body, { "sec-fetch-site": "same-site" })).status).toBe(403);
    expect((await call(signUp, body, { origin: "http://evil.example", host: "localhost" })).status).toBe(403);
    expect((await call(signUp, body, { origin: "null", host: "localhost" })).status).toBe(403);
    const { cookie } = await newUser("victim@example.com");
    const out = await logOut(new Request("http://localhost/x", { method: "POST", headers: { cookie, "sec-fetch-site": "cross-site" } }));
    expect(out.status).toBe(403);
    expect((await fablesFor(cookie)).status).toBe(200);
  });

  it("from the page itself are fine", async () => {
    const body = { email: "same@example.com", password: "long enough" };
    expect((await call(signUp, body, { "sec-fetch-site": "same-origin", origin: "http://localhost" })).status).toBe(201);
  });
});
