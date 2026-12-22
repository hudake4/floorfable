import { describe, expect, it } from "vitest";
import { tempAccounts } from "../test/accounts.ts";
import {
  checkPassword,
  createUser,
  EmailTakenError,
  endSession,
  findUserByLogin,
  hashPassword,
  lockedOut,
  recordFailure,
  forgiveFailures,
  startSession,
  userForToken,
} from "./auth.ts";
import { db } from "./db.ts";

tempAccounts();

describe("passwords", () => {
  it("accepts the right one and nothing else", async () => {
    const stored = await hashPassword("correct horse");
    expect(stored).not.toContain("correct horse");
    expect(await checkPassword("correct horse", stored)).toBe(true);
    expect(await checkPassword("correct horsf", stored)).toBe(false);
    expect(await checkPassword("", stored)).toBe(false);
  });

  it("salts each hash, so two people with the same password look different", async () => {
    expect(await hashPassword("same")).not.toBe(await hashPassword("same"));
  });

  it("treats differently composed letters as the same password", async () => {
    const stored = await hashPassword("caf\u00e9 au lait");
    expect(await checkPassword("cafe\u0301 au lait", stored)).toBe(true);
  });

  it("refuses damaged records instead of trying them", async () => {
    for (const stored of ["", "scrypt", "plain", "scrypt$99999999$8$1$c2FsdA==$AA==", "scrypt$16384$8$1$c2FsdA==$AAAA"]) {
      expect(await checkPassword("x", stored)).toBe(false);
    }
  });
});

describe("accounts", () => {
  it("makes accounts and signs in with them", async () => {
    const made = await createUser("ada@example.com", "analytical engine");
    expect(await findUserByLogin("ada@example.com", "analytical engine")).toEqual(made);
    expect(await findUserByLogin("ada@example.com", "difference engine")).toBeNull();
    expect(await findUserByLogin("nobody@example.com", "analytical engine")).toBeNull();
  });

  it("never keeps the password itself", async () => {
    await createUser("grace@example.com", "hopper-hopper");
    const rows = db().prepare("SELECT * FROM users").all();
    expect(JSON.stringify(rows)).not.toContain("hopper-hopper");
  });

  it("allows one account per email", async () => {
    await createUser("once@example.com", "first password");
    await expect(createUser("once@example.com", "second password")).rejects.toBeInstanceOf(EmailTakenError);
  });
});

describe("sessions", () => {
  it("works until it ends or expires", async () => {
    const user = await createUser("sess@example.com", "session pass");
    const { token, expires } = startSession(user.id);
    expect(expires.getTime()).toBeGreaterThan(Date.now() + 29 * 86_400_000);
    expect(userForToken(token)).toEqual(user);
    expect(userForToken(token + "x")).toBeNull();
    expect(userForToken(undefined)).toBeNull();

    db().prepare("UPDATE sessions SET expires_at = ?").run(Date.now() - 1);
    expect(userForToken(token)).toBeNull();

    const second = startSession(user.id).token;
    endSession(second);
    expect(userForToken(second)).toBeNull();
  });

  it("keeps only a fingerprint of the token", async () => {
    const user = await createUser("print@example.com", "fingerprint pass");
    const { token } = startSession(user.id);
    expect(JSON.stringify(db().prepare("SELECT * FROM sessions").all())).not.toContain(token);
  });
});

describe("wrong passwords", () => {
  it("lock an email out after ten, until the time is up", () => {
    const start = 1_000_000;
    for (let i = 0; i < 9; i++) recordFailure("lock@example.com", start);
    expect(lockedOut("lock@example.com", start)).toBe(false);
    recordFailure("lock@example.com", start);
    expect(lockedOut("lock@example.com", start + 60_000)).toBe(true);
    expect(lockedOut("someone-else@example.com", start)).toBe(false);
    expect(lockedOut("lock@example.com", start + 15 * 60_000)).toBe(false);
  });

  it("are forgiven by a correct one", () => {
    for (let i = 0; i < 10; i++) recordFailure("forgive@example.com");
    forgiveFailures("forgive@example.com");
    expect(lockedOut("forgive@example.com")).toBe(false);
  });
});
