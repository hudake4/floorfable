import { readFileSync } from "node:fs";

import { expect, it } from "vitest";

import { buildOpenApi } from "./openapi.ts";

it("keeps openapi.json in step with the contract (run `npm run openapi` if this fails)", () => {
  expect(JSON.parse(readFileSync(new URL("../openapi.json", import.meta.url), "utf8"))).toEqual(
    JSON.parse(JSON.stringify(buildOpenApi())),
  );
});
