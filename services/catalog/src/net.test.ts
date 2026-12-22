import { expect, it } from "vitest";

import { isPublicAddress, publicLookup } from "./net.ts";

const PRIVATE = [
  "127.0.0.1",
  "10.1.2.3",
  "172.16.0.1",
  "192.168.1.1",
  "169.254.169.254",
  "100.64.0.1",
  "0.0.0.0",
  "::1",
  "fd00::1",
  "fe80::1",
  "::ffff:127.0.0.1",
  "64:ff9b::a00:1",
  "2002:7f00:1::",
  "nonsense",
];

async function lookUp(...addresses: readonly string[]): Promise<unknown> {
  const { promise, resolve } = Promise.withResolvers<unknown>();
  const answers = addresses.map((address) => ({ address, family: 4 }));
  const lookup = publicLookup((_host, _options, reply) => {
    reply(null, answers);
  });
  lookup("shop.test", {}, (problem, address) => {
    resolve(problem?.message ?? address);
  });
  return promise;
}

it.each(PRIVATE)("knows that %s isn't on the open internet", (address) => {
  expect(isPublicAddress(address)).toBe(false);
});

it.each(["8.8.8.8", "172.15.0.1", "2606:4700:4700::1111"])("knows that %s is on the open internet", (address) => {
  expect(isPublicAddress(address)).toBe(true);
});

it("refuses names that lead to a private address, even among public ones", async () => {
  expect(await lookUp("8.8.8.8")).toBe("8.8.8.8");
  expect(await lookUp("10.0.0.5")).toMatch(/isn't on the public internet/u);
  expect(await lookUp("8.8.8.8", "169.254.169.254")).toMatch(/isn't on the public internet/u);
});
