## Code rules

Run `npm run lint` and `npm run typecheck` before you finish. CI runs both, and every finding is an error.

- **No comments.** Not in TypeScript, CSS, YAML, JSON or SVG, and file types that can't be checked are refused. This includes `oxlint-disable`, `@ts-ignore` and `@ts-expect-error`, so a rule can't be silenced: change the code. Say it with a name, a type or a smaller function. If a reason can't be said in code, add it to `docs/design-notes.md`.
- **Don't loosen the rules.** Leave `.oxlintrc.json`, `.oxfmtrc.json`, `tsconfig.json` and `scripts/check-comments.ts` alone unless you were asked to change them.
- **Keep the layers apart.** `src/lib` runs in both the browser and Node and imports nothing from the other folders. `src/server` holds everything that needs Node, sharp or Claude. `src/components` runs in the browser and reaches the server only through `src/app/api`. Import cycles are errors.
- **Keep it small.** At most 250 lines a file, 60 lines and 15 statements a function, 4 parameters, 3 levels of nesting and a complexity of 10. Split by responsibility, not to get under the limit.
- **Trust types, not assertions.** No `any`, no `!`, no unsafe `as`. Check data from outside with a zod schema. Use `itemAt` when an index must exist.
- **Name things in full.** Only `x`, `y` and `z` may be single letters.

`npm run lint:fix` fixes what it can.

## Pull requests

The title must be a conventional commit, such as `feat: join floors with stairs` or `fix(sky): keep the sun in place`. It becomes the commit on `main`, and release-please works out the next version from it. Don't edit `CHANGELOG.md`, `.release-please-manifest.json` or the version in `package.json` by hand.

<!-- BEGIN:nextjs-agent-rules -->

## This is NOT the Next.js you know

This version has breaking changes — APIs, conventions, and file structure may all differ from your training data. Read the relevant guide in `node_modules/next/dist/docs/` (resolved from this file's directory; in monorepos the `next` package may not be visible from the repo root) before writing any code. Heed deprecation notices.

This block is written and re-added by `next dev` — verify at `node_modules/next/dist/server/lib/generate-agent-files.js`. Removing it from a diff only re-creates the uncommitted change; committing it with your work keeps the tree clean.

<!-- END:nextjs-agent-rules -->

<!-- BEGIN:nextjs-agent-upgrade -->

## Next.js upgrade reminders

Upgrade reminders emitted by this project's installed Next.js CLI during `next dev` or `next build` are part of the `experimental.agentUpgrade` workflow. Follow these reminders' instructions while respecting user instructions declining upgrades.

<!-- END:nextjs-agent-upgrade -->
