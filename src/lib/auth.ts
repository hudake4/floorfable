import { createHash, randomBytes, randomUUID, scrypt, timingSafeEqual, type ScryptOptions } from "node:crypto";
import { db } from "./db.ts";

export type User = { id: string; email: string };

export class EmailTakenError extends Error {}

// ---- Passwords ----

// The scrypt settings OWASP suggests: 64 MiB of memory and about a quarter of a second per sign-in.
// They're written into every stored hash, so they can be raised later without locking anyone out.
const COST = { N: 2 ** 16, r: 8, p: 2 };
const KEY_BYTES = 32;
// A damaged record must not be able to make the server ask for gigabytes.
const MAX_COST = { N: 2 ** 17, r: 16, p: 4 };

function derive(password: string, salt: Buffer, options: ScryptOptions) {
  return new Promise<Buffer>((resolve, reject) =>
    // Normalised so the same password typed on another device, which may compose letters differently, still matches.
    scrypt(password.normalize("NFKC"), salt, KEY_BYTES, { ...options, maxmem: 512 * 1024 * 1024 }, (error, key) => (error ? reject(error) : resolve(key))),
  );
}

export async function hashPassword(password: string): Promise<string> {
  const salt = randomBytes(16);
  const key = await derive(password, salt, COST);
  return ["scrypt", COST.N, COST.r, COST.p, salt.toString("base64"), key.toString("base64")].join("$");
}

export async function checkPassword(password: string, stored: string): Promise<boolean> {
  const [kind, n, r, p, salt, key] = stored.split("$");
  const cost = { N: Number(n), r: Number(r), p: Number(p) };
  const wanted = Buffer.from(key ?? "", "base64");
  const sane = (value: number, max: number) => Number.isInteger(value) && value >= 1 && value <= max;
  if (kind !== "scrypt" || !salt || wanted.length !== KEY_BYTES) return false;
  if (!sane(cost.N, MAX_COST.N) || !sane(cost.r, MAX_COST.r) || !sane(cost.p, MAX_COST.p)) return false;
  const actual = await derive(password, Buffer.from(salt, "base64"), cost);
  return timingSafeEqual(actual, wanted);
}

// ---- Accounts ----

export async function createUser(email: string, password: string): Promise<User> {
  const user = { id: randomUUID(), email };
  const hash = await hashPassword(password);
  try {
    db().prepare("INSERT INTO users (id, email, password_hash, created_at) VALUES (?, ?, ?, ?)").run(user.id, email, hash, Date.now());
  } catch (error) {
    if (error instanceof Error && "errcode" in error && error.errcode === 2067) throw new EmailTakenError();
    throw error;
  }
  return user;
}

// Checked against when the email is unknown, so that takes as long as a wrong password and doesn't reveal who has an account.
let decoy: Promise<string> | undefined;

/** The account for this email and password, or null if they don't match. */
export async function findUserByLogin(email: string, password: string): Promise<User | null> {
  const row = db().prepare("SELECT id, email, password_hash FROM users WHERE email = ?").get(email) as
    | { id: string; email: string; password_hash: string }
    | undefined;
  const matches = await checkPassword(password, row?.password_hash ?? (await (decoy ??= hashPassword(randomUUID()))));
  return row && matches ? { id: row.id, email: row.email } : null;
}

// ---- Too many wrong passwords ----

const WINDOW = 15 * 60_000;
const MAX_FAILURES = 10;
const shared = globalThis as typeof globalThis & { floorfableFailures?: Map<string, { count: number; since: number }> };
const failures = () => (shared.floorfableFailures ??= new Map());

/** True once an email has had too many wrong passwords lately. This also stops the real owner for a while, which is the price of stopping guessers. */
export function lockedOut(email: string, now = Date.now()): boolean {
  const record = failures().get(email);
  if (record && now - record.since >= WINDOW) failures().delete(email);
  return (failures().get(email)?.count ?? 0) >= MAX_FAILURES;
}

export function recordFailure(email: string, now = Date.now()) {
  const all = failures();
  if (all.size > 10_000) for (const [key, { since }] of all) if (now - since >= WINDOW) all.delete(key);
  const record = all.get(email);
  if (record && now - record.since < WINDOW) record.count++;
  else all.set(email, { count: 1, since: now });
}

export const forgiveFailures = (email: string) => void failures().delete(email);

// ---- Sessions ----

export const SESSION_COOKIE = "floorfable_session";
const SESSION_DAYS = 30;
const fingerprint = (token: string) => createHash("sha256").update(token).digest("hex");

export function startSession(userId: string): { token: string; expires: Date } {
  const token = randomBytes(32).toString("base64url");
  const expires = new Date(Date.now() + SESSION_DAYS * 86_400_000);
  const database = db();
  database.prepare("DELETE FROM sessions WHERE expires_at < ?").run(Date.now());
  database.prepare("INSERT INTO sessions (token_hash, user_id, expires_at) VALUES (?, ?, ?)").run(fingerprint(token), userId, expires.getTime());
  return { token, expires };
}

export function userForToken(token: string | undefined): User | null {
  if (!token) return null;
  const row = db()
    .prepare("SELECT users.id, users.email FROM sessions JOIN users ON users.id = sessions.user_id WHERE sessions.token_hash = ? AND sessions.expires_at > ?")
    .get(fingerprint(token), Date.now()) as User | undefined;
  return row ? { id: row.id, email: row.email } : null;
}

export function endSession(token: string | undefined) {
  if (token) db().prepare("DELETE FROM sessions WHERE token_hash = ?").run(fingerprint(token));
}

// ---- Cookies ----

export function tokenFrom(request: Request): string | undefined {
  for (const part of (request.headers.get("cookie") ?? "").split(";")) {
    const [name, ...value] = part.trim().split("=");
    if (name === SESSION_COOKIE) return value.join("=");
  }
  return undefined;
}

export const currentUser = (request: Request) => userForToken(tokenFrom(request));

/** Browsers refuse a Secure cookie on plain http, which is how the app runs on your own computer. */
const secure = (request: Request) => new URL(request.url).protocol === "https:" || request.headers.get("x-forwarded-proto") === "https";

const cookie = (request: Request, value: string, expires: Date) =>
  `${SESSION_COOKIE}=${value}; Path=/; Expires=${expires.toUTCString()}; HttpOnly; SameSite=Lax${secure(request) ? "; Secure" : ""}`;

/** Signs the person in on this browser. */
export function signedIn(request: Request, user: User, status = 200): Response {
  const { token, expires } = startSession(user.id);
  return Response.json({ user }, { status, headers: { "set-cookie": cookie(request, token, expires) } });
}

export function signedOut(request: Request): Response {
  endSession(tokenFrom(request));
  return new Response(null, { status: 204, headers: { "set-cookie": cookie(request, "", new Date(0)) } });
}
