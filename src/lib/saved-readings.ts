import { mkdir, readFile, writeFile } from "node:fs/promises";
import path from "node:path";

/** Answers Claude has already given, so the same picture is never paid for twice. */
const folder = () => process.env.FLOORFABLE_CACHE_DIR ?? path.join(process.cwd(), ".cache", "readings");
const fileFor = (key: string) => path.join(folder(), `${key}.json`);

export async function findReading<T>(key: string): Promise<T | null> {
  try {
    return JSON.parse(await readFile(fileFor(key), "utf8"));
  } catch {
    // Missing or damaged: ask again.
    return null;
  }
}

export async function saveReading(key: string, answer: unknown): Promise<void> {
  try {
    await mkdir(folder(), { recursive: true });
    await writeFile(fileFor(key), JSON.stringify(answer));
  } catch (error) {
    // Worth knowing about, but no reason to throw away a reading that worked.
    console.error("Couldn't save the reading:", error);
  }
}
