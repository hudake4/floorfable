import { readdirSync, readFileSync } from "node:fs";
import * as nodeModule from "node:module";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { describe, expect, it } from "vitest";

// The service is started with plain `node`, which removes types but doesn't compile TypeScript. Vitest is more
// forgiving, so a test run can pass while the service won't start. This checks every file with Node's own stripper.
const here = path.dirname(fileURLToPath(import.meta.url));
const strip = (nodeModule as { stripTypeScriptTypes?: (code: string, options: { mode: "strip" }) => string }).stripTypeScriptTypes;

const files = [here, path.join(here, "adapters")].flatMap((dir) =>
  readdirSync(dir)
    .filter((name) => name.endsWith(".ts") && !name.endsWith(".test.ts"))
    .map((name) => path.join(dir, name)),
);

describe.skipIf(!strip)("the service's files", () => {
  it.each(files.map((file) => [path.relative(here, file), file]))("%s can be run by Node as it is", (_name, file) => {
    expect(() => strip!(readFileSync(file as string, "utf8"), { mode: "strip" })).not.toThrow();
  });
});
