import { hasText } from "./has-text.ts";

export type Env = Readonly<Record<string, string | undefined>>;

type Range = { fallback: number; min: number; max?: number };

export function findSetting(env: Env, name: string): string | null {
  const value = env[name];
  return hasText(value) ? value : null;
}

export function requireSetting(env: Env, name: string): string {
  const value = findSetting(env, name);
  if (value === null) {
    throw new Error(`${name} isn't set. See .env.example.`);
  }
  return value;
}

export function readNumber(env: Env, name: string, { fallback, min, max = Infinity }: Range): number {
  const raw = findSetting(env, name);
  if (raw === null) {
    return fallback;
  }
  const value = Number(raw);
  if (!Number.isFinite(value) || value < min || value > max) {
    const limit = max === Infinity ? "" : ` and at most ${max}`;
    throw new RangeError(`${name} must be a number of at least ${min}${limit}, not "${raw}".`);
  }
  return value;
}
