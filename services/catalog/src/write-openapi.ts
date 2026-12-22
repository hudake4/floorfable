import { writeFile } from "node:fs/promises";

import { buildOpenApi } from "./openapi.ts";

export async function writeOpenApi(): Promise<void> {
  await writeFile(new URL("../openapi.json", import.meta.url), `${JSON.stringify(buildOpenApi(), null, 2)}\n`);
}
