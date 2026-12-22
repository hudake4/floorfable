import { describe, expect, it } from "vitest";

import { StudioFrame as frameFor } from "./StudioFrame.tsx";

const ann = { id: "ann", email: "ann@example.com" };
const bob = { id: "bob", email: "bob@example.com" };

describe("the studio when someone else signs in", () => {
  it("starts afresh, so nothing stays open for the next person", () => {
    const frames = [ann, bob, null, { ...ann }].map((user) => frameFor({ user }));

    expect(frames).toMatchObject([{ key: "ann" }, { key: "bob" }, { key: "visitor" }, { key: "ann" }]);
  });
});
