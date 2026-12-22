# Floorfable

Upload a floor plan, explore your home in 3D, and get it furnished to your style and budget.

> **Status:** early prototype. You can turn a floor plan, as a PDF or a picture, into a 3D model and walk through it. If a document has several floors, you pick which one to see; they aren't joined into one house yet. You can create an account and save floor plans as **Fables** to come back to. Room photos, the style questionnaire and furniture search aren't built yet.

## Run it

You need Node 22.13 or later.

```bash
npm install
npm run dev
```

Open http://localhost:3000. The sample apartment works straight away. To read your own floor plans, give the app access to Claude and restart it:

```bash
ant auth login   # or set ANTHROPIC_API_KEY, ant CLI: https://platform.claude.com/docs/en/cli-sdks-libraries/cli/quickstart
```

To use a key, copy `.env.example` to `.env.local` and paste the key there. Never commit `.env.local`. Each reading is billed to your Anthropic account.

**Don't put this version on the internet.** Accounts only decide who can see which Fables. Reading a plan doesn't need one, and anyone can make an account, so anyone who found the app could still spend your Anthropic credit. For that reason it only accepts connections from your own computer.

## How it works

1. `src/lib/document.ts` opens the file in the browser and draws its pages. A PDF itself never leaves the browser, only pictures of its first 12 pages.
2. `src/lib/find-floors.ts` asks Claude where each complete floor is, leaving out photos and optional extras. With more than one, you pick a floor.
3. `src/lib/image.ts` turns the picture of that floor the right way up, cuts off blank borders and resizes it, so the positions Claude reports match its pixels.
4. `src/lib/read-plan.ts` sends it to Claude, which returns walls, doors, windows, rooms and printed measurements in the compact format set by `src/lib/plan/schema.ts`.
5. `src/lib/plan/build.ts` works out the real-world scale, squares up the walls, closes the corners and cuts the openings.
6. `src/components/Stage.tsx` draws the result. `src/lib/plan/walk.ts` stops you walking through walls.

## Accounts and Fables

Create an account from the bar across the top (or at `/signup`), or sign in at `/login`. Then save the floor plan on show as a **Fable**. A Fable keeps the picture you uploaded, what Claude read from it, its name, the units and the sun settings. Open it from **Your Fables** in the sidebar, which the account menu and the **Your Fables** link in the top bar jump to, on any device you sign in on. The model comes back as you left it. **Save changes** writes over the open Fable and **Save a copy** makes a second one, handy for trying a different set-up. You can keep 50.

Nothing needs setting up. Everything is kept in one SQLite file, `.data/floorfable.db`, which is created on first use. Set `FLOORFABLE_DATA_DIR` to keep it somewhere else. Back that file up, because it is the only copy; deleting it deletes every account and Fable.

- Passwords are stored as salted scrypt hashes, never as text. Signing in sets a cookie that scripts can't read, good for 30 days, and signing out ends it on the server too.
- Only a fingerprint of each sign-in cookie is stored, so a copy of the file can't be used to sign in as anyone.
- Ten wrong passwords for one email locks it for 15 minutes. That also stops its owner for a while.
- Requests that another website makes through your browser are refused.
- There's no password reset, email check or account deletion yet.

Signing in leaves the page, so a plan you've just uploaded has to be uploaded again afterwards. That costs nothing: the same picture is never read twice. Signing out from the account menu keeps what's on screen. Pictures of each screen are in `docs/`.

The code is in `src/lib/auth.ts` (passwords, sessions), `src/lib/fables.ts` (saving) the routes under `src/app/api/auth` and `src/app/api/fables`, and the pages `src/app/login`, `src/app/signup` and `src/components/Masthead.tsx`. Every Fable query includes who owns it, so nobody can open, change or delete another person's.

## Materials

`src/lib/materials.ts` picks a floor for each kind of room: tile in kitchens, bathrooms and laundries, concrete in garages, paving outdoors, and oak-look boards everywhere else. Walls and ceilings are light plaster. Everything is true to scale, so a board is the same width in every room.

The materials are scans from [Poly Haven](https://polyhaven.com), free for any use. They're served by this app from `public/materials`, which lists every source in `SOURCES.md`, and add about 1.1 MB to the first visit for the sample apartment. Plain colours show until they arrive, and stay if they can't be loaded. A picture of a real room adds soft light that brings out their texture, and dims with the daylight.

To swap a scan, change it in `src/lib/materials.ts`, run `node scripts/make-materials.ts`, and copy the average colour it prints back into that file.

## Opening a home

A home opens as a flat plan, and its walls rise in a wave from left to right over two seconds. This plays for the sample, for each new reading and whenever you switch floors. You can turn and zoom throughout, and **Walk through** finishes it at once. If your system asks for reduced motion, the finished home shows straight away.

`src/lib/plan/rise.ts` sets the timing. Only the drawing changes: the plan always has full-height walls, so walking and sunlight are worked out as usual.

## Walking through

**Walk through** flies you down from above and in through the front door, which takes about three seconds. A drag, a tap or any walking key skips to the end, and Esc takes you back above. If your system asks for reduced motion, you start at eye level straight away.

Plans don't say which door is the front one, so `src/lib/plan/entrance.ts` works it out: a door from outside into a hallway if there is one, then a living room, then any other room. It never picks a garage door, and uses a door off a patio or balcony only if there's no other. If no door will do, or the way in is blocked, you come down from above into the largest room. `src/lib/plan/flight.ts` plans a path that stays clear of the walls.

## Sunlight

The light is even by default. Switch on **Real sunlight** to see where the sun falls for any date, time and city, and press **Play the day** to watch it move. Set which way the top of the plan faces, or the sun will come in on the wrong side.

`src/lib/sun.ts` works out the sun's position, and `src/lib/plan/roof.ts` adds an unseen roof so the sun only gets in through windows and open doors. Every door stands open, including the garage's. Direct sun is accurate; light bouncing around a room is only approximated, so rooms without windows look brighter than they would be. Neighbouring buildings, trees and roof overhangs aren't included. All of this runs in the browser and costs nothing.

## Lighting quality

The view has two quality levels, set under **Quality**:

| | Corner shadows | Film-style colour | Glow around bright windows | Distance blur, from above only |
| --- | --- | --- | --- | --- |
| **High** | finer | yes | yes | yes |
| **Low** | yes | yes | no | no |

The first visit starts on High, or on Low for touch screens and devices with two cores or 2 GB of memory. If frames then prove slow, below about 40 a second, it drops to Low until the page is reloaded. A level you pick yourself is remembered in the browser and never overruled.

`src/lib/quality.ts` holds these rules and `src/lib/use-quality.ts` the level in use; anything that should differ between levels calls `useQuality()`. `src/components/Effects.tsx` sets up the effects, which draw only when the view does. `three` stays below 0.188 because `postprocessing` needs it to.

Reloading the page goes back to the sample. Readings are kept in `.cache/readings`, so uploading the same picture again is instant and free. Delete that folder to clear them.

## What a reading costs

About 1 to 2 cents for a simple plan and about 3 for each floor of a detailed one, such as a builder's brochure. These choices keep it there:

- **Claude Sonnet 5.6 reads every plan.** Claude Opus 5.6 costs about twice as much, so it steps in only when more than a tenth of the doors and windows match no wall, when no model can be built, or when someone presses "Read this plan again".
- **Claude Haiku 5.5 finds the floors,** for less than a tenth of a cent on a two-page brochure. Only the floors you pick are read in detail.
- **Replies are bare lists of numbers.** The length of the reply is a large part of the price.
- **The instructions are cached,** which makes plans read within five minutes of each other cheaper.
- **The same picture is never paid for twice,** unless someone asks for a new reading.

The terminal running the app prints the price of every reading. For a hard limit, set a monthly spend limit in the [Claude Console](https://platform.claude.com).

Average over five test plans with known measurements, December 2026:

| Model and effort | Price | Doors, windows and passages missed | Typical position error |
| --- | --- | --- | --- |
| Opus 5.6, low | 2.6¢ | 0 of 184 | under 1 cm |
| **Sonnet 5.6, medium** | **1.4¢** | **0 of 184** | **under 1 cm** |
| Haiku 5.5, high | 0.3¢ | 2 of 184 | 4 cm |
| Haiku 5.5, medium | 0.2¢ | 6 of 184 | 4 cm |

Prices include the caching discount; a one-off reading costs up to half a cent more on Sonnet. Haiku's misses came without any warning, which is why it isn't the default. The test plans are computer-drawn, so expect real ones to be harder.

## Check it

```bash
npm test                # needs no key and costs nothing
npm run typecheck
npm run eval            # Claude reads five plans with known answers; billed, about 7 to 10 cents
```

Run `eval` after changing the prompt, the model or the format. It stops starting new readings at 50 cents unless you pass `--max-usd`. The options are listed at the top of `scripts/eval/run.ts`.

## What's next

- [x] Floor plan to 3D model
- [x] PDFs and documents with several floors
- [x] Real sunlight by place, date and time
- [ ] Floors joined into one house, with stairs
- [x] Accounts and saved Fables
- [ ] Room photos, to give the AI more context
- [ ] Style questionnaire and budget
- [ ] Furniture from real stores that fits the style, the space and the budget
