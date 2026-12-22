import { readFile, stat } from "node:fs/promises";

import { describe, expect, it } from "vitest";

import { RECIPES } from "./recipes.ts";

describe("public/furniture", () => {
  it("is a small download", async () => {
    const { size } = await stat("public/furniture/models.json");

    expect(size).toBeLessThan(250_000);
  });

  it("lists every model of the kit it uses", async () => {
    const sources = await readFile("public/furniture/SOURCES.md", "utf8");
    const used = Object.values(RECIPES).flatMap(({ parts }) => parts.map(({ model }) => model));

    expect([...new Set(used)].filter((model) => !sources.includes(model))).toStrictEqual([]);
  });
});
