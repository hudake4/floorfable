# Floorfable

Upload a floor plan, explore your home in 3D, and get it furnished to your style and budget.

> **Status:** early prototype. You can turn a floor plan, as a PDF or a picture, into a 3D model and walk through it. If a document has several floors, you pick which one to see; they aren't joined into one house yet. You can create an account and save floor plans as **Fables** to come back to. Room photos, the style questionnaire and furniture search aren't built yet.

## Run it

You need Node 22.13 or later.

```bash
npm install
npm run dev
```

Open http://localhost:3000. You start at the sign-in page. **Look around the sample home** works without an account; for everything else, create one, and find the link that confirms your email in the terminal. To read your own floor plans, give the app access to Claude and restart it:

```bash
ant auth login   # or set ANTHROPIC_API_KEY, ant CLI: https://platform.claude.com/docs/en/cli-sdks-libraries/cli/quickstart
```

To use a key, copy `.env.example` to `.env.local` and paste the key there. Never commit `.env.local`. Each reading is billed to your Anthropic account.

**Don't put this version on the internet.** Reading a plan needs an account, but anyone can make one and there's no limit per person yet, so anyone who found the app could spend your Anthropic credit. For that reason it only accepts connections from your own computer.

### Run it with Docker

Each release has an image for Intel and ARM. Copy `.env.example` to `.env.docker`, fill in `BETTER_AUTH_URL` (`http://localhost:3000` on your own computer) and `BETTER_AUTH_SECRET`, then:

```bash
docker run --detach --name floorfable --publish 127.0.0.1:3000:3000 \
  --env-file .env.docker --volume floorfable:/data ghcr.io/petzkod5/floorfable:latest
```

Accounts, Fables and saved readings are kept in the `floorfable` volume, so they survive a new version. Back it up, and run only one container on it at a time. `/api/health` says whether the app can use its database.

The image runs as if it were online, so the list under [Before putting it online](#before-putting-it-online) applies: signing up with an email is refused, and people need Google, GitHub, Apple or Pocket ID to sign in. The sample home works without any of that.

To check that an image was built by this repo, run `gh attestation verify oci://ghcr.io/petzkod5/floorfable:latest --repo petzkod5/floorfable`. To build your own, run `docker build --tag floorfable .`.

## How it works

1. `src/components/studio/document.ts` opens the file in the browser and draws its pages. A PDF itself never leaves the browser, only pictures of its first 12 pages.
2. `src/server/find-floors.ts` asks Claude where each complete floor is, leaving out photos and optional extras. With more than one, you pick a floor.
3. `src/server/image.ts` turns the picture of that floor the right way up, cuts off blank borders and resizes it, so the positions Claude reports match its pixels.
4. `src/server/read-plan.ts` sends it to Claude, which returns walls, doors, windows, rooms and printed measurements in the compact format set by `src/server/reply.ts`.
5. `src/lib/plan/build.ts` works out the real-world scale, squares up the walls, closes the corners and cuts the openings.
6. `src/lib/plan/furniture/furnish.ts` chooses furniture for each room.
7. `src/components/stage/Stage.tsx` draws the result. `src/lib/plan/walk.ts` stops you walking through walls and furniture.

## Furniture

Living rooms, dining rooms, kitchens, bedrooms, bathrooms, laundries and offices get simple furniture at real sizes. Other rooms stay empty. The **Furniture** switch hides it, and then you can walk where it stood.

Fixed rules in the browser place it, so it costs nothing and the same plan always looks the same. Large pieces stand against walls, 80 cm stays clear on both sides of every door and passage, and nothing taller than 1 m stands in front of a window. `src/lib/plan/furniture/ground.ts` checks that every room can still be reached on foot. Whatever doesn't fit is left out, so a small or oddly shaped room may stay nearly empty. These are ordinary pieces for judging space, not products you can buy.

The models are Kenney's Furniture Kit, which is in the public domain (CC0). `public/furniture/SOURCES.md` lists where each came from. To change a size, edit `src/lib/plan/furniture/catalog.ts` and run `scripts/make-furniture.ts`.

## Accounts and Fables

The app opens at the sign-in page, `/login`, and the studio at `/` needs an account. Once signed in, save the floor plan on show as a **Fable**. A Fable keeps the picture you uploaded, what Claude read from it, its name, the units and the sun settings. Open it from **Your Fables** in the sidebar, which the account menu and the **Your Fables** link in the top bar jump to, on any device you sign in on. The model comes back as you left it. **Save changes** writes over the open Fable and **Save a copy** makes a second one, handy for trying a different set-up. You can keep 50.

The sample apartment, at `/sample`, is open to everyone. Reading your own floor plan needs an account.

Everything is kept in one SQLite file, `.data/floorfable.db`, which is created on first use. Set `FLOORFABLE_DATA_DIR` to keep it somewhere else. Back that file up, because it is the only copy; deleting it deletes every account and Fable. If you ran an earlier version of accounts, delete `.data/` once before starting this one.

### Signing in

[Better Auth](https://better-auth.com) handles sign-in. Signing up with an email and password sends a link to confirm the address, and you can't sign in until you've opened it. Open it in the browser you signed up in, or try to sign in first; anywhere else you're asked to choose a new password, in case someone else used your address. **Forgot password?** sends a link to choose a new one, which also signs you out everywhere. No email service is connected yet, so `npm run dev` prints these emails, links included, in the terminal.

You can also offer Google, GitHub, Apple and [Pocket ID](https://pocket-id.org). Each button appears once its keys are in `.env.local`; `.env.example` lists them. Tell each service to send people back to `http://localhost:3000/api/auth/callback/google`, ending in `github`, `apple` or `pocket-id` for the others. Apple only accepts a public https address, so it can't be tried on your own computer.

- Someone who signs in two ways with the same email gets one account, but only if the email is confirmed both here and by the other service.
- A service that hasn't confirmed someone's email can't be used to sign in. In Pocket ID, an administrator marks emails as verified.
- Passwords are stored as salted scrypt hashes, never as text. Signing in sets a cookie that scripts can't read, good for 30 days, and signing out ends it on the server too.
- Ten wrong passwords for one email locks it for 15 minutes from the last one, even if they arrive all at once or the app restarts. That also stops its owner for a while, unless they reset the password.
- Signing up with an email that's taken looks the same as any other sign-up. The owner gets a message about it. If the address was never confirmed, the message has a link to choose the password, and any password chosen before stops working.
- Requests that another website makes through your browser are refused, and other websites can't show Floorfable inside a frame.
- If one service's keys are wrong, only its button stops working.
- There's no account deletion yet.

Signing out goes back to the sign-in page. If your session ends while you work, the floor plan stays on screen with a note to sign in again; signing in then leaves the page, so the plan has to be opened again. Pictures of the screens are in `docs/`.

`src/server/auth.ts` and `src/server/auth-options.ts` set up Better Auth, `src/server/providers.ts` the other services and `src/server/email.ts` the emails. `requireSignedIn` in `src/server/signed-in-user.ts` guards pages, and `requireUser` in `src/server/requests.ts` guards the API. `src/server/fables.ts` saves Fables, and every query in it includes who owns them, so nobody can open, change or delete another person's.

### Before putting it online

`npm start` needs `BETTER_AUTH_URL`, which must be https unless it's your own computer, and a `BETTER_AUTH_SECRET` of at least 32 characters. Nobody can sign in until both are right; the terminal says what's wrong. Set `TRUSTED_PROXIES` to the address of your proxy, so limits count each visitor separately and nobody can fake their address. It takes IP addresses and ranges, separated by commas.

These are still missing:

- an email service in `src/server/email.ts`. Until then, signing up and resetting a password with an email are refused in production
- a limit on how many plans each person can have read

## Materials

`src/lib/materials.ts` picks a floor for each kind of room: tile in kitchens, bathrooms and laundries, concrete in garages, paving outdoors, and oak-look boards everywhere else. Walls and ceilings are light plaster. Everything is true to scale, so a board is the same width in every room.

The materials are scans from [Poly Haven](https://polyhaven.com), free for any use. They're served by this app from `public/materials`, which lists every source in `SOURCES.md`, and add about 1.1 MB to the first visit for the sample apartment. Plain colours show until they arrive, and stay if they can't be loaded. A picture of a real room adds soft light that brings out their texture, and dims with the daylight.

To swap a scan, change it in `src/lib/materials.ts`, run `node scripts/make-materials.ts`, and copy the average colour it prints back into that file.

## Opening a home

A home opens as a flat plan, and its walls rise in a wave from left to right over two seconds. This plays for the sample, for each new reading and whenever you switch floors. You can turn and zoom throughout, and **Walk through** finishes it at once. If your system asks for reduced motion, the finished home shows straight away.

`src/lib/plan/rise.ts` sets the timing. Only the drawing changes: the plan always has full-height walls, so walking and sunlight are worked out as usual.

## Walking through

**Walk through** flies you down from above and in through the front door, which takes about three seconds. A drag, a tap or any walking key skips to the end, and Esc takes you back above. If your system asks for reduced motion, you start at eye level straight away.

Click the view to look around with the mouse, as in a first-person game; the first Esc gives the mouse back and the second leaves. Dragging works too, and is how you look around on a touch screen. Move with W A S D or the arrow keys, and hold Shift to run.

While you move, in either view, large and very sharp screens get a slightly softer picture that is quicker to draw. If frames still come slower than 60 a second, the moving picture also gives up corner shadows, reflections and glow, and then as much sharpness as it takes. This holds at both quality levels, until the page is reloaded. A fifth of a second after the view comes to rest, the full picture is back. `src/lib/pixel-budget.ts` lists the steps and `src/lib/pace.ts` picks one.

Plans don't say which door is the front one, so `src/lib/plan/front-doors.ts` works it out: a door from outside into a hallway if there is one, then a living room, then any other room. It never picks a garage door, and uses a door off a patio or balcony only if there's no other. If no door will do, or the way in is blocked, you come down from above into the largest room. `src/lib/plan/flight.ts` plans a path that stays clear of the walls and the furniture.

## Sunlight

The light is even by default. Switch on **Real sunlight** to see where the sun falls for any date, time and city, and press **Play the day** to watch it move. Set which way the top of the plan faces, or the sun will come in on the wrong side.

`src/lib/sun.ts` works out the sun's position, and `src/lib/plan/roof.ts` adds an unseen roof so the sun only gets in through windows and open doors. Every door stands open, including the garage's. Direct sun is accurate; light bouncing around a room is only approximated, so rooms without windows look brighter than they would be. Neighbouring buildings, trees and roof overhangs aren't included. All of this runs in the browser and costs nothing.

While you walk, and through the windows, you see a sky worked out from how air scatters sunlight at that hour, with the sun where the shadows say it is. The light in the home takes its colours from it. From above, the cutting mat stays the background. Clouds, weather and stars aren't included, and night is a plain dark blue, bright enough indoors to find your way around.

The sky needs the High quality level. It loads only once you switch sunlight on: about 160 KB, all from this app. On Low, or if it can't load, the sky is one plain colour that changes with the hour.

`src/components/stage/sky/sky-light.ts` works out the sky's colours and `sky.ts` beside it draws it, using [`@takram/three-atmosphere`](https://github.com/takram-design-engineering/three-geospatial/tree/main/packages/atmosphere). Its data is cut from 33 MB to 130 KB by keeping only the view from the ground; `public/sky/SOURCES.md` lists its source and licence. After updating the package, run `node scripts/make-sky.ts` to cut the data again, and copy the checksums it prints to `src/lib/sky-data.ts`.

## Lighting quality

The view has two quality levels, set under **Quality**:

| | Corner shadows | Film-style colour | Floor reflections | Glow around bright windows | Distance blur, from above only | Real sky, in sunlight |
| --- | --- | --- | --- | --- | --- | --- |
| **High** | finer | yes | yes | yes | yes | yes |
| **Low** | yes | yes | no | no | no | no |

The first visit starts on High, or on Low for touch screens and devices with two cores or 2 GB of memory. If frames then prove slow, below about 40 a second while the view stands still or well below 60 while it moves, it drops to Low until the page is reloaded. A level you pick yourself is remembered in the browser and never overruled.

Tile reflects windows and walls more clearly than oak, concrete barely does, and paving not at all; `reflects` in `src/lib/materials.ts` sets how much. All floors share one extra drawing of the home per frame, however many rooms there are (`src/components/stage/reflections/room-reflection.ts`). From above, floors only reflect the walls, a little more strongly than real ones would. The sky counts as brighter in a floor than it's drawn, or windows would hardly stand out from white walls.

`src/lib/quality.ts` holds these rules and `src/components/quality/use-quality.ts` the level in use; anything that should differ between levels calls `useQuality()`. `src/components/stage/effects/Effects.tsx` sets up the effects, which draw only when the view does. `three` stays below 0.188 because `postprocessing` needs it to.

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

## Furniture catalog

A separate service, in `services/catalog`, reads furniture stores in the background and publishes the products that can be placed in a room: a picture of our own, a description, a category and a full width, depth and height for each option. The app asks it over HTTP through `src/server/catalog/client.ts`, so shoppers never wait on a store. Furniture search in the app isn't connected to it yet.

It has its own dependencies, database and containers. How to run it, the API and how to add a store are in [`services/catalog/README.md`](services/catalog/README.md).

## Check it

```bash
npm test                # needs no key and costs nothing
npm run lint            # code rules, the ban on comments, and formatting
npm run lint:fix        # fixes what can be fixed automatically
npm run typecheck
npm run eval            # Claude reads five plans with known answers; billed, about 7 to 10 cents
```

Run `eval` after changing the prompt, the model or the format. It stops starting new readings at 50 cents unless you pass `--max-usd`:

```bash
npm run eval -- --models claude-opus-5-6,claude-sonnet-5-6 --efforts low,medium --trials 2
npm run eval -- --cases photo,office --tiles 2400
npm run eval -- --draw   # saves the test pictures without calling Claude
```

All of these except `eval` also run on every pull request, which has to pass them before it can be merged. CI builds the app and starts the Docker image too. The rules are in `.oxlintrc.json` and summed up in [AGENTS.md](AGENTS.md). Code comments aren't allowed, so the reasons behind surprising code are in [docs/design-notes.md](docs/design-notes.md).

## Releases

Pull requests are squashed into one commit with the pull request's title, so the title has to be a [conventional commit](https://www.conventionalcommits.org), such as `feat: join floors with stairs`. [release-please](https://github.com/googleapis/release-please) reads those commits and keeps a pull request open with the next version and its changelog. GitHub holds back that pull request's checks because a bot opened it, so choose **Approve workflows to run** on it first. Merging it tags the release and publishes the image.

Until 1.0, `feat` and breaking changes raise the middle number, and `fix` and `perf` the last one. The other types don't make a release by themselves.

If publishing the image fails, open the run under **Actions** and choose **Re-run failed jobs**.

## What's next

- [x] Floor plan to 3D model
- [x] PDFs and documents with several floors
- [x] Real sunlight by place, date and time
- [ ] Floors joined into one house, with stairs
- [x] Accounts and saved Fables
- [ ] Room photos, to give the AI more context
- [ ] Style questionnaire and budget
- [x] A saved catalog of furniture from real stores, kept fresh in the background
- [ ] Furniture from that catalog that fits the style, the space and the budget

## Licence

[MIT](LICENSE.md). The furniture, materials and sky data come from others; each folder's `SOURCES.md` in `public/` says where from and on what terms.
