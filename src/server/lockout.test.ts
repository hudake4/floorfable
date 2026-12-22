import { describe, expect, it } from "vitest";

import { forgiveFailures, lockedOut, recordFailure } from "./lockout.ts";

const START = 1_000_000;
const MINUTE = 60_000;

function fail(email: string, times: number) {
  for (let count = 0; count < times; count++) {
    recordFailure(email, START);
  }
}

describe("wrong passwords", () => {
  it("lock an email out after ten, until the time is up", () => {
    fail("lock@example.com", 9);

    expect(lockedOut("lock@example.com", START)).toBe(false);

    fail("lock@example.com", 1);

    expect(lockedOut("lock@example.com", START + MINUTE)).toBe(true);
    expect(lockedOut("someone-else@example.com", START)).toBe(false);
    expect(lockedOut("lock@example.com", START + 15 * MINUTE)).toBe(false);
  });

  it("are forgiven by a correct one", () => {
    fail("forgive@example.com", 10);
    forgiveFailures("forgive@example.com");

    expect(lockedOut("forgive@example.com", START)).toBe(false);
  });
});
