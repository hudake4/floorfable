import { describe, expect, it } from "vitest";

import { closeDatabases } from "../../../../server/db.ts";
import { forgetPasswordTries, startPasswordTry } from "../../../../server/lockout.ts";
import { tempAccounts, tryPasswords } from "../../../../test/accounts.ts";

const START = 1_000_000;
const MINUTE = 60_000;

tempAccounts();

describe("password tries", () => {
  it("stop after ten, until the time is up", async () => {
    await expect(tryPasswords("lock@example.com", 10, START)).resolves.not.toContain(false);
    await expect(startPasswordTry("lock@example.com", START + MINUTE)).resolves.toBe(false);
    await expect(startPasswordTry("someone-else@example.com", START + MINUTE)).resolves.toBe(true);
    await expect(startPasswordTry("lock@example.com", START + 15 * MINUTE)).resolves.toBe(true);
  });

  it("lock for the full time, counted from the last one", async () => {
    await tryPasswords("slow@example.com", 1, START);
    await tryPasswords("slow@example.com", 9, START + 14 * MINUTE);

    await expect(startPasswordTry("slow@example.com", START + 28 * MINUTE)).resolves.toBe(false);
    await expect(startPasswordTry("slow@example.com", START + 29 * MINUTE)).resolves.toBe(true);
  });

  it("are counted for the person, however the email is written", async () => {
    await tryPasswords("Case@Example.com", 10, START);

    await expect(startPasswordTry("case@example.com", START)).resolves.toBe(false);
  });

  it("are forgotten after a correct one", async () => {
    await tryPasswords("forgive@example.com", 10, START);
    await forgetPasswordTries("forgive@example.com");

    await expect(startPasswordTry("forgive@example.com", START)).resolves.toBe(true);
  });

  it("survive a restart", async () => {
    await tryPasswords("restart@example.com", 10, START);
    await closeDatabases();

    await expect(startPasswordTry("restart@example.com", START)).resolves.toBe(false);
  });
});
