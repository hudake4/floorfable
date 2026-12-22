import { mkdir, readFile, writeFile } from "node:fs/promises";
import path from "node:path";

import type { z } from "zod";

import { readingsFolder } from "./env.ts";

function fileFor(key: string): string {
  return path.join(readingsFolder(), `${key}.json`);
}

export async function findReading<Answer>(key: string, schema: z.ZodType<Answer>): Promise<Answer | null> {
  try {
    const text = await readFile(fileFor(key), "utf8");
    return schema.parse(JSON.parse(text));
  } catch {
    return null;
  }
}

export async function saveReading(key: string, answer: unknown): Promise<void> {
  try {
    await mkdir(readingsFolder(), { recursive: true });
    await writeFile(fileFor(key), JSON.stringify(answer));
  } catch (error) {
    console.error("Couldn't save the reading:", error);
  }
}
