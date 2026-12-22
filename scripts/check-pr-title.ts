import { isConventionalTitle, TITLE_TYPES } from "./pr-title/conventional-title.ts";

const title = process.argv[2] ?? "";

if (isConventionalTitle(title)) {
  console.info(`"${title}" is a conventional commit.`);
} else {
  console.error(`"${title}" isn't a conventional commit. Edit the pull request's title to look like one of these:

  feat: join floors with stairs
  fix(sky): keep the sun where the shadows say it is

It can start with ${TITLE_TYPES.join(", ")}. Add ! before the colon for a breaking change.`);
  process.exitCode = 1;
}
