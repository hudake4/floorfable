import { randomBytes, scrypt, timingSafeEqual } from "node:crypto";
import type { BinaryLike, ScryptOptions } from "node:crypto";
import { promisify } from "node:util";

import { z } from "zod";

type Cost = { cost: number; blockSize: number; parallelization: number };

const COST: Cost = { cost: 2 ** 16, blockSize: 8, parallelization: 2 };
const KEY_BYTES = 32;
const SALT_BYTES = 16;
const MAX_MEMORY = 512 * 1024 * 1024;

const deriveKey = promisify<BinaryLike, BinaryLike, number, ScryptOptions, Buffer>(scrypt);

const storedSchema = z.tuple([
  z.literal("scrypt"),
  z.coerce
    .number()
    .int()
    .min(2)
    .max(2 ** 17),
  z.coerce.number().int().min(1).max(16),
  z.coerce.number().int().min(1).max(4),
  z.string().min(1),
  z.string().transform((key) => Buffer.from(key, "base64")),
]);

export async function hashPassword(password: string): Promise<string> {
  const salt = randomBytes(SALT_BYTES);
  const key = await derive(password, salt, COST);
  return [
    "scrypt",
    COST.cost,
    COST.blockSize,
    COST.parallelization,
    salt.toString("base64"),
    key.toString("base64"),
  ].join("$");
}

export async function checkPassword(password: string, stored: string): Promise<boolean> {
  const parsed = storedSchema.safeParse(stored.split("$"));
  if (!parsed.success) {
    return false;
  }
  const [, cost, blockSize, parallelization, salt, wanted] = parsed.data;
  if (wanted.length !== KEY_BYTES) {
    return false;
  }
  const actual = await derive(password, Buffer.from(salt, "base64"), { cost, blockSize, parallelization });
  return timingSafeEqual(actual, wanted);
}

async function derive(password: string, salt: Buffer, cost: Cost): Promise<Buffer> {
  return deriveKey(password.normalize("NFKC"), salt, KEY_BYTES, { ...cost, maxmem: MAX_MEMORY });
}
