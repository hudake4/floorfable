# Design notes

Code comments aren't allowed in this repo. These are the reasons that names and types can't carry.

## Reading a plan

- **Pictures are resized before they are sent** (`src/server/image.ts`). Claude shrinks anything over 2576 pixels or 4784 tiles, which would shift every position it reports. Each 28 by 28 tile costs one token, so blank borders are cut off too. See [vision coordinates](https://platform.claude.com/docs/en/build-with-claude/vision-coordinates).
- **PDF pages and pictures are drawn on the processor** (`willReadFrequently` and `isOffscreenCanvasSupported: false` in `src/components/studio/document.ts`). The graphics card can give slightly different bytes each time, and then an answer that was already paid for isn't recognised.
- **PDFs are recognised by searching the first 1024 bytes,** because some have stray bytes before the marker.
- **A picture of a single floor is read as it was uploaded,** not from a redrawn copy. If the search for floors fails on a picture, it is still read whole; that also reports what's wrong if Claude can't be reached.
- **Saved readings are keyed by the settings, instructions, schema and picture,** so changing any of them asks Claude again.
- **Uploads from other websites are refused** (`src/server/requests.ts`), because every answer costs money.

## Talking to Claude

- **Only the schema goes to the SDK, not the parser** (`src/server/claude.ts`). With the parser, the SDK throws on cut-off JSON before we can see why Claude stopped.
- **One retry when `stop_reason` is `schema_enforcement_failed`.** Asking again usually works.
- **Haiku has no fallback model** to hand a declined request to, so it is sent without one.
- **The instructions are cached.** Requests within five minutes of each other share them at a discount.
- **Prices** in `src/server/claude-cost.ts` are dollars per million tokens, from the [pricing page](https://platform.claude.com/docs/en/about-claude/pricing).

## Accounts

- **`auth()` is made on first use,** because `next build` loads the routes, and importing one shouldn't create a database or need the production settings.
- **Each page checks who is signed in, not the layout around it.** Next.js can keep a layout while the page inside it changes, so a check there can be skipped. The API checks for itself too.
- **Better Auth and Fables share one database connection** (`src/server/db.ts`), so deleting a user removes their Fables with them.
- **The check on where a request comes from is switched on by name** (`disableOriginCheck: false`). Better Auth quietly turns it off in tests, which would then prove nothing.
- **`/api/auth` doesn't use `refuseOtherSites`.** Google, Apple and the others send people back there from their own sites, and Better Auth makes its own checks.
- **Accounts are joined only when both sides have confirmed the email.** Otherwise someone could sign up with your address, wait for you to arrive through Google, and keep their password for your account. That is why no provider is listed as trusted.
- **Sessions last 30 days and aren't extended.** Pages can read the session but can't set cookies, so the cookie and the database would drift apart.
- **A password try is counted before the password is checked,** and forgotten if it was right. Counting afterwards let a burst of guesses through, because they were all checked before the first was counted. Only a new session, or the note that the email is unconfirmed, proves it was right. Any other answer, such as one to a damaged request, proves nothing.
- **Requests from other websites are refused before a try is counted** (`formCsrfMiddleware` in `src/server/auth-guards.ts`). Better Auth only does this after our check, so any page could have locked someone out through its visitors.
- **The lockout counts wrong passwords per email,** next to Better Auth's limit per address, because guesses can come from many addresses. Emails without an account are counted too, so a lockout doesn't reveal who has one. Only a fingerprint of the email is kept, because people mistype other people's.
- **Sign-up is refused up front when email can't be sent.** Otherwise it would leave an account nobody can confirm.
- **In development the secret is made once and kept in `.data/`,** so restarting doesn't sign you out.
- **Apple's secret is signed each time it's used** (`src/server/apple-keys.ts`). It's a token that runs out, and Better Auth reads it only when it asks Apple something, so a getter always gives it a fresh one. Making `auth()` again now and then would also work, but two of them would open transactions on the one database connection at the same time, which fails.
- **The first start waits for Pocket ID.** If it's down, the app starts without it and tries again when someone uses it. If it answers nothing at all, the first sign-in page takes as long as the connection does to give up.
- **Emails are sent without making the reply wait** (`src/server/background.ts`). Otherwise a slow or failed one would reveal that an email has an account.
- **Pocket ID has to send a signed ID token.** `requireIdTokenVerification` makes sure one can be checked, but Better Auth still accepts an answer that has none, so `accountSubject` refuses those.
- **Every account has a confirmed email before anyone gets in** (`src/server/unconfirmed-accounts.ts`). Another service that hasn't confirmed the address is refused, because its user could be a stranger holding your email.
- **Until an email is confirmed, a second sign-up removes the first password.** Nobody knows which of the two owns the mailbox, so the password is chosen through a link sent there. Otherwise the owner would confirm an account whose password a stranger chose. An account without a password can't be confirmed with a plain link, not even an older one. Its owner is sent a link to choose a password.
- **A confirmation link only works in a browser that knows the password** (`src/server/known-browser.ts`), because it signed up there or has just tried to sign in. Anywhere else, the link could be one a stranger asked for, so whoever opens it chooses a password instead. It also means nobody can be signed in to a stranger's account by a link. The cookie isn't signed: it only says something about the browser it's in, and a stranger can't put it into someone else's.
- **Better Auth only answers the paths the app uses** (`IN_USE` in `src/server/auth-guards.ts`). It offers more, such as changing a password, that would each need the same care.
- **A password is checked once more after signing in** (`src/server/replaced-passwords.ts`). Checking takes a moment, and a reset in between only ends the sessions that exist by then. The second check comes after the session is saved, so either it notices the new password or the reset ends the session.
- **Resetting a password confirms the email,** because the link was in the mailbox. The moment an email is confirmed, either way, other services and sessions the account already had are removed. Accounts made before unconfirmed addresses were refused may hold a stranger's. A reset also uses up every other reset link, so an older email can't undo it.
- **Better Auth and Fables also share transactions.** A Fable or a password try written while a sign-up is being saved is undone if that sign-up fails. Anyone could make one fail with a short password, so `auth-guards.ts` refuses those before the transaction opens. What's left is rare and over within a moment: a service that hasn't confirmed an email, one reset link used twice at once, or a failure of the database itself.
- **A Fable on show remembers who saved it** (`ownerId`). A session that ends keeps it on screen, so nothing is lost, and the next person to sign in must not save over it.
- **Requests for Fables say who they're for** (`OWNER_HEADER`). Someone else may have signed in from another tab, and the browser would send their session with a request from this one.
- **The studio and the top bar start afresh for each person** (`src/components/studio/StudioFrame.tsx`). Following a link to the same page brings the new person's details to the plan the last one had open. Both sit in the page, not the layout, because Next.js keeps a layout as it was.
- **Signing out loads the sign-in page afresh,** so nothing of the last person is left in the browser's memory for the Back button to show.
- **The page policy in `next.config.ts` leaves out `/api`,** because headers set there replace a route's own, and saved pictures have a stricter one.
- **The home on the sign-in page has no furniture or labels.** It opens faster, and the labels would compete with the form.

## Building the model

- **Positions** are metres on the floor: x runs right and z runs down the page.
- **Walls within 3 degrees of square are squared up,** since they are almost always meant to be.
- **The scale comes from the longest printed measurements.** Room sizes may run between wall faces or wall middles, and across a small room that difference is large.
- **Walls traced in pieces are joined across an opening,** because otherwise the opening has no wall to sit in.
- **Wall ends move only along their own line** when corners are closed, so walls stay straight.
- **The roof covers everything the outside walls enclose,** not just the named rooms, which would leave holes over stairs and cupboards. It stops short of the outer faces, because an overhang would shade them like eaves the home may not have.
- **Walking moves in hops of 5 cm,** so a slow frame can't carry anyone through a thin wall. When the starting view is chosen, a direction with nothing in the way for 15 m is skipped: it looks out through a doorway.

## Sunlight

- **The sun's position** uses the low-precision formulas of the Astronomical Almanac, good to about 0.01 degrees until 2050.
- **The horizon is at -0.833 degrees,** because of the sun's size and the way air bends light.
- **A day's clock offset is worked out twice.** The first pass can land on the wrong side of a clock change; the second can't.
- **The first city listed for a time zone** in `src/lib/places.ts` is the one guessed for a computer set to that zone.
- **Shared locations are rounded to a tenth of a degree.** That moves the sun by nothing you could see and doesn't pin down a home.
- **Clock formatters are kept** (`src/lib/sun.ts`). Making one is slow, and playing the day needs several for every frame.
- **The sun's settings know how often a Fable has set them** (`src/components/studio/sun-state.ts`). While the day plays, one more change may already be on its way when a Fable opens. It belongs to an earlier count, so it's refused and the saved time stays.

## The real sky

- **One function turns the plan's directions into the sky's** (`src/components/stage/sky/sky-frame.ts`): x east, y up and z south, turned by the way the plan faces. The sun comes from `src/lib/sun.ts`, like the shadows, never from the package's own calendar.
- **The data is only the view from sea level, looking up.** The package keeps views down at the ground in the first half of its table. Those are never read, so `Sky` leaves that half empty. Below the horizon, the horizon's colour goes on.
- **The data is base64 inside JSON,** because the comment check refuses `.bin` files. It holds the same numbers, and the server compresses it to less than the plain file.
- **Each spot in the table holds red, green, blue and the red of the haze around the sun.** The haze's other colours follow from its red, as in the package's `GetExtrapolatedSingleMieScattering`.
- **`air.ts` reads the table the way the graphics card does,** so the light in the home matches the sky that's drawn.
- **Brightness follows the plain sky of the same hour.** The real range is far too wide for a screen. The middle of 16 spots sets the exposure, so the glow around the sun doesn't darken everything else.
- **Sunlight from straight above counts as white,** as it does to a camera. At dusk `DUSK_BALANCE` adds blue, because the data holds three colours of light, not all of them, which turns the blue of dusk to purple.
- **The sky's brightness levels off** below `BRIGHTEST_SKY`. Otherwise the glow around a low sun washes out to white and hides it.
- **The sky is never drawn for a sun lower than -4.5 degrees.** The data gets too coarse and dim, which would show as jumps, so from there dusk fades into the plain night.
- **Indoor light takes only half of the sky's tint,** and none at night, because walls and floors take the edge off it as light bounces around.
- **The sun is brighter than anything else but far below the truth,** which would drown the glow around windows. A little glare keeps it from being only a small dot.
- **The dome turns with the camera, never gets closer and is always as far off as can be.** It uses no more than the camera drawing it, so floors can reflect it too. Floors brighten it by the same amount as the flat sky, which it matches in brightness, and they blur the sun's small disc into the shine of its lamp.
- **A sheet over the mat fades it into the sky,** the way fog does with a flat one. It's drawn over the mat's lines and behind the glass, so there's no haze over the home.
- **The fog moves out of sight instead of going away,** because without any, every material would have to be made again.
- **From above the sky stays flat,** and it fades in with the flight down. It also fades in over 0.8 seconds once it has loaded.
- **The shaders are ready before the sky is shown,** so its first frame isn't held up. If anything fails, the flat sky simply stays.
- **The sky's data must match checksums kept in the code** (`src/lib/sky-data.ts`). Data damaged without a change in size would otherwise draw a sky in the wrong colours instead of leaving the flat one.
- **A little noise hides the steps between dark colours,** which would show as bands at dusk.

## Drawing the home

- **Frames are only drawn when something changes.** Anything that starts a movement calls `invalidate()` to ask for the first one, and `Walker` asks for the next while a key is held.
- **The first step after standing still counts as one ordinary frame.** The time since the last frame covers the whole pause and would make you jump. Taking no step would lose a quick tap.
- **Shadows are only redrawn when `Sunlight` renders or while the walls rise.** They depend on the sun and the home, not on where you look from, and drawing them for every frame of a walk doubled its cost.
- **The browser can take the graphics card away,** for example during sleep. Nothing else asks for a frame or for shadows once it's back, so `useContextRestored` does.
- **All solid walls are one shape** (`src/components/stage/wall-geometry.ts`). As separate blocks with a material per side they took hundreds of draws. Corners 8 to 11 of a three.js box are its top side.
- **Two extra lamps shade walls by the way they face,** and cast no shadows. Without them the corners between white walls can't be seen.
- **The roof casts a shadow though it isn't drawn,** so the sun only gets in through openings.
- **Window panes stay separate,** so the ones further away are drawn first and show through the nearer ones.

## Moving like a game

- **While you move, a second, softer picture is drawn** (`src/components/stage/effects/two-pictures.ts`). Nearly all the cost of a frame is in its pixels, and in motion nobody can count them. Both pictures keep their own buffers, because changing the size of one set, or of the canvas, held everything up for 0.2 to 1.4 seconds each time.
- **The last step of the softer picture draws on the full canvas,** which is what scales it up.
- **The composer's copy of the depth isn't in its types,** so it's looked up and checked. If it kept another size, the depth couldn't be copied into it.
- **`MotionWatch` compares where the camera is, not which keys are held,** so it covers the flight, the mouse and touch alike. Rising walls count as moving too. A move under a millimetre doesn't count, because a turn seen from above fades away without ever quite ending. The size is the one the orbit controls use themselves.
- **Frames keep coming while the view counts as moving,** even between two events of a slow mouse. Otherwise the wait for the mouse would look like a slow machine.
- **A slow machine gets a third, plain picture** (`src/components/stage/effects/plain-picture.ts`): the home and the film colours, nothing else. Per pixel that's about 0.4 of the work, measured at 4K. It draws into a corner of one buffer, so its sharpness can change without anything being made again.
- **The step is worked out from how late frames are,** not found by trying each one, so a very slow machine isn't slow for long. The goal is 13 ms and not 16.7, because a screen only shows whole refreshes and part of a frame's cost doesn't shrink with the picture.
- **A step that doesn't make frames quicker is undone.** The screen may run at 50 Hz, or the browser may hold frames back to save power. It's looked into again only if frames take a much different time and still aren't smooth. Every time that didn't help is remembered, so going back and forth between two can't start it again and again.
- **Frames must be slow twice in a row before anything changes,** at every step and while one is tried, because nothing is given back until the page is reloaded. A very long frame counts as two at most, so one hiccup is forgiven, but stalls that keep coming back aren't. Each judgement covers 0.8 seconds of moving, added up over short steps: shorter ones took chance stalls for a slow machine. A machine that misses 2% of refreshes at random, whatever is drawn, can still end up plainer than it needs. Forgiving that would also accept a steady 55 frames a second. The same goes if other work on the machine ends just as a plainer picture is tried.
- **The pace isn't judged while the walls rise,** because the page is still loading then.
- **Quality drops to Low only once you stand still,** because the shaders it makes would hold up a walk. It also waits until the plainer picture has proved quicker, since Low isn't undone.
- **The softer picture stays once it has been needed.** `N8AO` doesn't free all it made, so making it anew at every change of the window's size would add up.
- **The plain picture uses half-size colours** where the graphics card can draw them, and ordinary ones elsewhere.
- **Floors ask `isSeen` before they look for reflections.** Making other shaders for it would stall the first plain frame.
- **The picture for floor reflections always has the softer size.** It ends up blurred, and one size means nothing is made again when you stop.
- **Leaving can come before the browser hands over the mouse,** so the answer is awaited as an event. Older Firefox versions return no promise.
- **Speeding up and slowing down follow an exact formula** (`src/lib/glide.ts`), so a walk covers the same ground at any frame rate.
- **A click takes the mouse and a drag doesn't,** so both ways of looking around work. The mouse turns you towards where it goes; a drag pulls the room along.
- **Browsers use Esc to give the mouse back** and mostly keep that key press to themselves. If one passes it on, it still doesn't end the walk.
- **A browser may refuse the mouse,** for instance right after Esc. Dragging still works then.

## Raising the walls

- **Only the drawing changes.** The plan always has full-height walls, so walking and sunlight are worked out as usual.
- **A wall has one place in the wave,** taken from its middle. All of it rises together, so its doors and windows keep their proportions.
- **Flat walls are drawn 2.5 cm high,** so they lie on the floor like the lines of a drawing, and the plan stays flat for a moment so it can be recognised.
- **The clock starts with the first frame drawn,** not when React sets up the view, and that frame is always flat. A stall counts for no more than a tenth of a second, so it can't use up the animation.
- **Every corner's height is scaled in the shader** (`src/components/stage/rising-walls.ts`). Only heights change, so sides stay upright, tops stay flat and the way they face stays right. Sides carry their height as their texture position, so that shrinks with them or the texture would stretch.
- **The shader's name is set by hand.** Three.js tells shaders apart by the text of `onBeforeCompile`, which would be the same whatever the material did before.
- **A wall shape and what raises it are made together,** because React may run a memo twice and keep either result.
- **The unseen roof rests on the lowest wall.** Any higher and the sun would get in under it, or it would shade the flat plan from the air.
- **Room names are see-through while the walls rise,** not hidden, so screen readers can still read them out. They fade in but never out.

## Materials

- **Every material starts with single-dot pictures.** Swapping one picture for another needs no new shader, so nothing is recompiled when the real ones arrive.
- **The dot has the true picture's scale.** The shader places the bumps by the colour picture's scale, so bumps that arrive first, or alone, would otherwise show at the wrong size.
- **Pictures are tinted to the plain colour** using the average that `scripts/make-materials.ts` prints, so the home keeps its brightness when they arrive.
- **Walls are tinted white,** because their corners carry their own colours. The plain colour of `plaster` only sets the ceilings.
- **Failed downloads are forgotten,** so the next home tries again. Until then the plain colours or the even light stay.
- **Pictures are unpacked before they are used,** off the main thread, so their first frame isn't held up.
- **Texture positions are in metres,** from each corner's place in the home and not from its block. Boards are the same width in every room and run on through doorways, and plaster runs unbroken around doors and windows.
- **The shader hides that a picture repeats** (`src/components/stage/surface-shader.ts`). Boards and tiles are swapped by whole pieces, which leaves the joints where they are. Concrete fades between random parts of the picture.
- **The shader takes its slopes from the unbroken position.** The jump from one board to the next would otherwise pick a tiny version of the picture and draw a line.
- **What varies is set with defines,** which three.js uses to tell shaders apart, so materials that need different code never share one.
- **The picture of a room and the sky share the light** (`src/components/stage/room-light.ts`). Together they're as bright as the sky alone, so the picture never lights up a night or washes out the sun. The picture's light averages 1 from every direction, and a surface gathers pi times that. Its share is scaled by the sky's tone, because a dark blue sky gives less light than a white one of the same strength.
- **Scans are shifted so every board and tile starts at the edge** (`scripts/materials/surface.ts`), which lets the shader deal them out one by one. The joints are in pixels of the 2048-pixel original. The tile's contrast is softened, because weathered stone looks patchy as a clean indoor tile.
- **Rows near the top and bottom of the room's picture count for less,** because they cover less of the room.
- **An `.hdr` pixel is three colours sharing one exponent.** Its rows are packed by turning a run of equal bytes into a count and one byte.

## Floor reflections

- **One picture serves every floor.** They all lie at one height, so the home drawn from as far below the floor as the camera is above it holds what each of them reflects. This is the technique of drei's `MeshReflectorMaterial`, which would draw the home once per material.
- **The mirrored camera is flipped twice,** once for the floor and once in its picture, so shapes aren't turned inside out.
- **The near side of what the mirrored camera sees is tilted into the floor** (`src/components/stage/reflections/aim-mirror.ts`). See Lengyel, "Oblique View Frustum Depth Projection and Clipping". The cut lies half a centimetre lower, so the undersides of walls are in the picture and no light leaks in below them.
- **The picture reaches 15% further than the view,** so blurring has something to work with at the edges. Half the view's size is enough, because everything in it ends up blurred.
- **Floors and the ground are left out,** because they never show in a floor and would hide the room above. They're hidden by layer, not by visibility, which would also hide anything placed inside them. Instanced, batched and skinned shapes stay in, because their own shape doesn't say where they are.
- **The picture is taken after everything has moved,** the camera included, and before `Effects` draws the view. It never asks for a frame. If the sun has just moved, this draws its shadows and the view reuses them. What's hidden lies under everything else, so it casts none.
- **The picture's opacity holds how far off each thing is:** the share of the way from the camera to the thing that lies beyond the floor. The blur grows with that, and unlike a distance it can be averaged. Smaller and smaller copies let floors blur by any amount at the same cost.
- **The sky counts as 2.2 times brighter than it's drawn,** which is little brighter than a white wall. A real one is far brighter, which is why windows are what you notice in a floor. Its light spreads from the window it comes through, so it counts as 1.5 m high.
- **Whatever touches the floor counts most when edges are smoothed,** or the bright sky behind a far wall would show as a line along its foot. For the same reason the sharp picture has the last word on distance there, and the floor looks one dot further up.
- **Low angles smear the room along the view far more than across it,** which makes a floor look polished and not frosted. No ray may end up under the floor.
- **The reflection replaces the sheen from the picture of a made-up room,** which would otherwise be there twice. What a floor reflects it no longer shows of its own colour. Like varnish, it reflects little from straight above and much more at a low angle; `reflects` in `src/lib/materials.ts` is the most it ever does.
- **From above, floors reflect only the walls and furniture.** There's no ceiling, and behind the home is the colour of the mat. You only look steeply down, where real floors reflect little, so the walls add a stronger glow and the floor keeps all of its own colour. The sky and ceilings appear bit by bit on the way in.
- **The floors' shaders hold the room even when reflections are off** (`src/components/stage/reflections/room-in-floor.ts`). When you switch back, three.js reuses the shader it made before but gives it the values of the last one it made. Without the room in there, floors would show an old picture.

## Placing furniture

- **`furnish` only knows the plan.** It uses fixed rules and nothing random, so a plan always gives the same layout. Rows of pieces and places are scored, the best is tried first, and a piece that doesn't fit is left out.
- **At angle 0 a piece looks down the page,** and positive angles turn it left. Its place is the middle of its base.
- **Sizes in `catalog.ts` are the true sizes of the models.** `scripts/make-furniture.ts` makes the models to match and stops if one is off by more than 6 mm.
- **"Tall" is 1 m, not the 90 cm of a window sill,** so a tap or the back of a chair may peep over it.
- **Space to use a piece runs in front of it and beside its front half.** At a sink or stove it is slightly narrower than the piece, so the next row can start in line with it. Counters that meet in a corner may share theirs, as in any kitchen.
- **A line-up of kitchen pieces without a fridge exists for walls with windows,** because a fridge is too tall for those.
- **Beds and sofas prefer to face the bottom of the page.** The view from above opens there, where walls hide whatever has its back to you.
- **A room's outline may follow the middle of its walls or their faces,** so `wall-faces.ts` looks for the face at a few depths.
- **All four corners of a box can be inside an L-shaped room while the room's inner corner pokes into the box,** so `isBoxInside` checks the room's edges too.
- **A wall that stops just short of another counts as a way through** (`ways-through.ts`), since those are read as passages or not at all. Past a corner it only counts if a wall carries on in the same line. Otherwise it's open floor.
- **Only eight places are tried for each piece.** Checking that nothing gets cut off is the slow part. Right next to a place that failed, the same would happen again, so those are skipped.

## Keeping every room in reach

- **Furniture can't cut off part of a home if it never closes a ring** (`src/lib/plan/furniture/runs.ts`). Seen from the middle of a body, every wall and piece grows by the body's radius, and what's left between them is floor. Things too close together to walk between form one run. A new piece splits the floor just when it touches the same run in two separate places. This follows the edges of the shapes themselves, with a look every 2.5 cm, because squares would miss narrow or slanted passages.
- **Three sets of runs are kept.** One lets people walk round outside. One counts the outdoors as a solid, so nobody has to leave the home to get to another room. The last does so with a little more room to pass, so a narrow gap never replaces an easier way.
- **If it's too close to call whether two touches are one, they count as two,** so the piece is left out rather than a room shut off.
- **Squares are only used to see that a piece doesn't fill a room.** A square counts as open when the straight step to the next one is clear too. Rooms too tight for squares keep every spot where someone can stand (`tight-spots.ts`).
- **Pieces stay clear of both sides of a gap narrower than 50 cm,** so getting in and out stays as easy as it was.
- **When furniture appears around someone, `stepAside` takes the shortest walk to clear floor,** never through a wall. Someone right beside a piece may stay, unless it has shut them in.

## Drawing furniture

- **The models are glTF saved as `.json`,** with the shapes inside as text. The check for comments refuses `.glb`, and this costs about 14 KB more to download.
- **Colours sit on the corners of the models,** so all the furniture in a home is one shape with one material and takes one draw.
- **Faces without any area are dropped.** They face nowhere, so a pixel of one has no colour that can be worked out, and the window glow then turns the whole picture black.
- **Until the models arrive nothing is solid,** since there's nothing to see. A failed download is forgotten, so switching furniture off and on tries again.
- **`Furniture` asks for new shadows when it appears and when it goes,** because nothing else would.
- **It rises with the last of the walls,** so no piece stands higher than the wall behind it. It isn't drawn before that: pressed flat, a blanket and its mattress lie too close together to tell which is on top, and stripes show.

## Flying in

- **Plans don't say which door is the front one,** so `src/lib/plan/front-doors.ts` ranks them. What lies on each side is measured, because walls are sometimes wrongly marked as outer or inner. Rooms may be traced along the walls' faces or their middles, so it looks a little way off first.
- **Of two doors alike, the narrower wins, then the lower one on the page.** The wide one is often a patio door, and plans are usually drawn with the front at the bottom. A wide door into a space nobody named is most likely a garage's.
- **The camera sees through anything closer than 15 cm** (`CAMERA_GAP`), so the path keeps that far from walls and furniture. A camera that starts closer mustn't get closer still.
- **The gap to a wall is searched along each move,** because checking points could miss a corner between them. Along a straight line the gap to a box only ever shrinks and then grows, so the search closes in on the smallest.
- **Panes are far thinner than their walls** in `wallBlocks`, because the camera can be in the recess in front of one.
- **The path never drops through where a ceiling would be.** Coming down inside another wing and out through its open door would.
- **Furniture is avoided at its true height, even while it's hidden** (`src/lib/plan/surroundings.ts`). The path is then the same either way, and nothing lands on you when it appears. Barriers only matter to someone on their feet, so a wardrobe higher than your head has to count as a block too. With one in the way the camera comes down more steeply, at worst straight down.
- **A camera that starts inside a piece or a wall just leaves it** (`blocksAround`). It can't avoid what it's already in, but it still avoids everything else.
- **`planArrival` takes a step of no length** from the usual starting spot, which moves you clear of anything standing there.
- **High up, the same distance looks shorter,** so the flight goes faster there and slower near the ground, which leaves time to see the door.
- **Heading and pitch change separately,** which keeps the horizon level and can't flip the view. The view looks up at the door in good time, or most of what you'd see is the ground in front of it. With no door it looks at the floor until you're below the ceiling, so you never see it appear.
- **Ceilings are one-sided,** so from above you look and fly straight through them. They're hidden while the camera climbs out of a room, where they would be in the way.
- **Zooming in or panning can leave the camera among the walls,** so `src/lib/plan/climb.ts` gets it out over them first. It steps aside from door and window tops, and where it's too tight to climb with room to spare it takes the first way that touches nothing.
- **How far in you are is kept outside React** (`src/components/stage/entry.ts`), because it changes every frame. `Walker` moves the camera before anything that depends on where it is.
- **The first frame of a flight counts as one ordinary frame,** because the time since the last one covers the whole pause before you set off.
- **The even light changes gradually on the way in,** so nothing jumps when you set off.
- **The hint about skipping is hidden for reduced motion,** because there's no flight to skip.

## Lighting effects

- **`Effects` takes over the film curve and smooth edges from the renderer,** which is why the canvas is flat and has no antialiasing of its own.
- **Only the first of the two buffers is smoothed.** The home is always drawn into that one. The second passes finished pictures along, and smoothing it too would waste about a sixth of every frame.
- **Glass clears the picture's opacity,** which nothing else uses. A white wall can be brighter than the sky outside, so brightness alone can't pick out the windows. Only what's seen through that mark may glow, and `FilmColor` sets the opacity back so the page can't show through.
- **Glass writes no depth,** so corner shadows and the distance blur work on what's behind it and the panes never look smudged. That also means `N8AO` has no see-through things to correct for, and correcting anyway would draw the scene twice more.
- **Nothing is drawn as far off as the sky,** so a depth of exactly 1 means sky. The limits for everything else start above a white wall in even light.
- **The glow and the amount of blur are worked out at half size,** because they end up blurred or barely show.
- **The distance blur is only for the view from above.** While walking it would blur the things people want to see. It follows the camera, so the whole home stays sharp at any zoom. The home stands on the origin.
- **The blur takes the least of a few neighbours,** which keeps the home's own edges out of it, and things in focus don't smear onto what's around them.
- **`FilmColor` works on brightness as the eye sees it,** not as light adds up.
- **Skies and backgrounds are brightened first** (`src/components/stage/effects/before-film.ts`). The film curve changes every colour, so one meant to look a certain way is run through the curve backwards. Three.js divides by 0.6 before its curve. The test reads the numbers from three.js's own shader, so an upgrade can't drift from ours.
- **The mat's cloth is lighter than the mat's colour,** because the lighting deepens dark colours. In even light it comes out right.
- **The mat's lines are faint** so distant ones don't shimmer, write no depth so they catch no corner shadows, and are drawn before the glass so it covers them.
- **The quality is kept outside React** (`src/components/quality/use-quality.ts`), so the page and the 3D view, which React draws separately, always agree. The server can't know the device, so it answers High.
- **Only a frame that came right after another is timed.** A gap usually means nothing moved. If nothing is drawn for two screen refreshes, the view has gone quiet and the next frame doesn't count.
- **Quality is judged on 40 frames,** enough that a few slow ones after loading can't tip it. Frames over 25 ms, below 40 a second, make turning and walking look jerky.

## The furniture catalog

These are about `services/catalog`. What it does is in [its README](../services/catalog/README.md).

### Talking to stores

- **Addresses are checked as part of connecting** (`src/net.ts`). A store controls its links, redirects and DNS, and any of them could point at our own network or a cloud's metadata service. Checking a name before connecting would let it change its answer in between.
- **A 401 or 403 for `robots.txt` means stay out, and a server error means we can't know.** Any other missing file allows everything. A failure isn't remembered, so the next run tries again.
- **Matching a `robots.txt` pattern never backtracks** (`src/robots-pattern.ts`), so a hostile pattern costs nothing.
- **A 200 without any addresses isn't an empty shop.** "Checking your browser" pages look like that.
- **Being refused says nothing about a product,** so its page isn't marked as looked at.

### Sizes and categories

- **Raise `PARSER_VERSION` when a change could give a different size.** Otherwise sizes from the older reader stay.
- **A listing without a size doesn't erase one found on the product's page.** Only reading the page again does.
- **A size counts for an option only if it is about that option or all options share it.** Options of different lengths can still share a height, and a sofa stays as deep as it gets longer.
- **Two bare numbers are read with the longer one as the width,** or as the depth of something you lie on, because the text doesn't say which side is the front.
- **The height of a sofa's back is used when no other height is given,** because that is how tall it stands.
- **The rule whose match ends last names the product** (`src/taxonomy`). In English the last noun names the thing: a "table lamp" is a lamp. The earlier rule wins a tie, which is how "coffee table" beats "table", so keep specific rules first.
- **Tags are ignored.** Stores tag pillows "Sofas" so that people find them there.
- **A price of zero means no price.** Stores print 0.00 for things you configure first.

### Keeping it straight

- **A run left open by a dead worker is closed only when its store is claimed again,** so a live run is never mistaken for a dead one.
- **A lease's token goes up each time it changes hands,** and every write checks it. That is what stops a slow worker from overwriting a newer one.
- **The publication gate runs in the transaction that made the change, with the products locked.** Otherwise two workers could publish different halves of an update.
- **Products are always locked before their pictures,** so mirroring can't deadlock with a run saving the same product.
- **`published` is never cleared,** so a home saved with a product still opens after the store drops it.
- **Size, price and stock are on the same row** (`product_variants`), so filters always judge the same option.
- **Taking a picture moves its next attempt into the future.** That keeps other workers off it, and frees it if the worker dies.
- **Pictures are re-encoded,** which drops anything hidden in them, and named by their fingerprint, so what is behind an address never changes.

### Answering

- **Kept answers go stale by age alone,** so every copy of the API catches up without being told. `Age` counts the time in our cache towards the caller's two minutes.
- **Answers are `private`** because they need a token.
- **Without a token, requests from browsers are refused.** Any website can make a visitor's browser call their own computer.
- **`src/contract.ts` imports nothing else from the service,** because the app's build includes only that file, and `src/rooms.ts` for a test.

### Running it

- **One image runs the API, the worker and the migrations** (`dist/api-main.js`, `dist/worker-main.js` and `dist/migrate-main.js`).
- **Migrations are TypeScript,** because the comment check refuses files it can't read, such as SQL.
- **`rustfs-permissions` runs first** because RustFS is user 10001, which can't write to a new volume until it owns it.
- **The worker gets 30 seconds to stop,** enough to finish the batch being saved.

## Building and releasing

- **`NEXT_OUTPUT=standalone` is only set in the Dockerfile.** `npm start` doesn't work with that output.
- **The image has no shell or package manager** (the distroless base in `Dockerfile`), so there's less to attack and update. To look inside, start its Node: `docker run --rm -it --entrypoint /nodejs/bin/node floorfable`.
- **The release pull request's checks wait for someone to approve them.** GitHub does that for pull requests opened with the default token. Starting them from the release workflow wouldn't help, because the rules on `main` don't count checks from a run started that way. The way around it is a GitHub App or a personal token to look after.
- **The image is published by the same workflow that makes the release,** because a tag made with the default token doesn't start another one.
- **`.release-please-manifest.json` keeps its line breaks.** release-please copies the layout it finds, and the format check refuses the file on one line.
- **Each architecture is built on its own kind of machine and joined afterwards,** because emulating ARM is many times slower.
- **Actions and base images are pinned by checksum,** so a moved tag can't change what runs. Dependabot updates them.
- **Tests may take 30 seconds each.** The ones that fly through every furnished home pass 5 seconds on a busy machine.
- **Dependabot leaves `three` below 0.188** because `postprocessing` needs it to.
