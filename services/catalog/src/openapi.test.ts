import { readFile } from "node:fs/promises";

import { expect, it } from "vitest";

import { buildOpenApi } from "./openapi.ts";

it("keeps openapi.json in step with the contract (run `npm run openapi` if this fails)", async () => {
  const saved = await readFile(new URL("../openapi.json", import.meta.url), "utf8");
  expect(buildOpenApi()).toEqual(JSON.parse(saved));
});
