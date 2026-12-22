import { describe, expect, it } from "vitest";

import { isConventionalTitle } from "./conventional-title.ts";

describe("checking a pull request's title", () => {
  it.each([
    "feat: join floors with stairs",
    "fix(sky): keep the sun where the shadows say it is",
    "feat!: drop the first version of saved Fables",
    "feat(api)!: rename the Fables route",
    "chore(main): release 0.1.0",
    "fix(deps): bump the production group across 1 directory with 3 updates",
    "chore(deps-dev): bump vitest from 5.1.2 to 5.1.3",
  ])("accepts %s", (title) => {
    expect(isConventionalTitle(title)).toBe(true);
  });

  it.each([
    "",
    "Open on the sign-in page",
    "feature: join floors with stairs",
    "Feat: join floors with stairs",
    "feat:join floors with stairs",
    "feat: ",
    "feat(): join floors with stairs",
    "feat (sky): add clouds",
    " feat: join floors with stairs",
  ])("refuses %j", (title) => {
    expect(isConventionalTitle(title)).toBe(false);
  });
});
