import { describe, expect, it } from "vitest";

import { safeNext } from "./redirect.ts";

describe("safeNext", () => {
  it("keeps places on this site", () => {
    expect(safeNext("/")).toBe("/");
    expect(safeNext("/?fable=1#fables")).toBe("/?fable=1#fables");
    expect(safeNext(["/a", "/b"])).toBe("/a");
  });

  it.each([
    ["nothing", undefined],
    ["an empty string", ""],
    ["another site", "https://evil.example"],
    ["a protocol-relative address", "//evil.example"],
    ["a backslash trick", `/${String.fromCodePoint(92)}evil.example`],
    ["a scheme without slashes", "mailto:someone@evil.example"],
    ["a relative path", "studio"],
    ["a control character", "/ok\r\nSet-Cookie: x=y"],
    ["the login page", "/login?next=/"],
    ["the signup page", "/signup"],
    ["the reset page", "/reset-password?token=x"],
  ])("sends %s to the studio", (_, value) => {
    expect(safeNext(value)).toBe("/");
  });
});
