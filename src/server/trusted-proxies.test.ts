import { afterEach, describe, expect, it, vi } from "vitest";

import { findTrustedProxies } from "./trusted-proxies.ts";

describe("the trusted proxies", () => {
  afterEach(() => {
    vi.unstubAllEnvs();
  });

  it("can be left out", () => {
    vi.stubEnv("TRUSTED_PROXIES", "");

    expect(findTrustedProxies()).toStrictEqual([]);
  });

  it("can be addresses and ranges", () => {
    vi.stubEnv("TRUSTED_PROXIES", "10.0.0.1, 192.168.0.0/16,::1, fd00::/8");

    expect(findTrustedProxies()).toStrictEqual(["10.0.0.1", "192.168.0.0/16", "::1", "fd00::/8"]);
  });

  it.each(["proxy.example.com", "10.0.0.0/33", "10.0.0"])("can't be %s", (entry) => {
    vi.stubEnv("TRUSTED_PROXIES", `10.0.0.1,${entry}`);

    expect(() => findTrustedProxies()).toThrow(entry);
  });
});
