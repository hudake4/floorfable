import type { Logger } from "../../src/log.ts";

export function recordingLog(): Logger & { lines: string[] } {
  const lines: string[] = [];
  const record =
    (level: string) =>
    (message: string): void => {
      lines.push(`${level} ${message}`);
    };
  return { lines, info: record("info"), warn: record("warn"), error: record("error") };
}
