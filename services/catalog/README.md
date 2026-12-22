# Furniture catalog service

Reads furniture stores in the background, copies their pictures, and publishes the products that are complete enough to put in a room. The app asks it for furniture over HTTP. Nobody waits for a store: the API only reads what is already published.

It is a service of its own, with its own `package.json`, build, settings and container. It shares nothing with the Next.js app except the [contract](#the-contract).

```text
stores ──► catalog-worker ──► PostgreSQL ──► catalog-api ──► the app
              │  candidates, then the publication gate         ▲
              └──► RustFS / any S3 store ── our copies of pictures
```

- **`catalog-worker`** reads stores, mirrors pictures and publishes. Run as many as you like: a lease in the database gives each store to one worker at a time.
- **`catalog-api`** only reads (and can leave the workers a note to refresh a store). It keeps no state, so run as many as you like.

## Run it

With Docker:

```bash
cd services/catalog
cp .env.example .env          # then change the passwords and the token
docker compose up --build --detach --wait
CATALOG_API_TOKEN=$(grep '^CATALOG_API_TOKEN=' .env | cut -d= -f2-)
curl -H "Authorization: Bearer $CATALOG_API_TOKEN" 'http://127.0.0.1:4100/v1/products?category=sofa'
```

Without, given a PostgreSQL and an S3 store (Node 22.18 or later):

```bash
npm ci && npm run build
npm run migrate               # needs DATABASE_URL
npm run start:worker
npm run start:api
npm run scrape -- --source medley     # one store, once
```

## What gets published

A scraped product is a **candidate**. It becomes **published**, and visible to the app, only when it has all of:

1. at least one picture that we downloaded, checked and stored ourselves,
2. a description,
3. a category,
4. at least one option with a known width, depth **and** height.

Until then it is **staged**, with the reasons kept, and no endpoint returns it. `GET /v1/sources` counts what each store's staged products lack, which is the first place to look when a store seems empty.

When a store stops selling something it is **archived**: gone from every listing, but still there by id with its pictures and sizes, marked `delisted`. Dropped options stay on their product the same way, marked `discontinued`. Nothing that was ever published is deleted, so saved homes keep their furniture.

**Rugs** have to state a thickness like everything else, and most stores don't. Set `CATALOG_RUG_HEIGHT_CM` (1 is sensible) to publish them with a stand-in, marked `heightIsNominal`. It is off until someone decides that is what we want.

**Pictures** are only copied from stores with `"imageRightsConfirmed": true` in [`sources.json`](./sources.json), and none has it yet. `robots.txt` says nothing about keeping copies: check the store's terms, or use an affiliate feed, before setting it. For development, `CATALOG_MIRROR_UNCONFIRMED=true` skips the check.

## Sizes

One convention everywhere: **width** is left to right seen from the front, **depth** is front to back, **height** is overall. For things you lie on (beds, mattresses, chaises) the width is the narrow side and the depth is head to foot, however the store wrote it.

The service works in centimetres. Each option also carries `sceneSize` in metres, `x` = width, `y` = height, `z` = depth, which is what the app's 3D scene uses.

Sizes belong to an **option**, not a product: a sofa at 72″ and 88″ is two different objects. They come from, in order: markup for that option, the option's own name (`Sofa 88"`, `5' x 8'`), text about that option, then text that holds for all options. The reader ([`src/dimensions`](./src/dimensions)) would rather say nothing than guess:

- On a product page it only reads the description, the parts marked as dimensions, and what is under a "Dimensions" heading. Styles, other products and shared questions are left out.
- It skips parts (seat, arm, drawer, box, chaise), and gives nothing when mentions disagree.
- `PARSER_VERSION` goes up when the reader changes. Sizes from an older version are read again, and corrected or withdrawn.

Expect gaps. Stores word sizes in endless ways, some only in a PDF or a picture, and Maiden Home refuses bots on its product pages, which we respect.

## The API

For our own servers only. Without a token it listens on `127.0.0.1` and refuses browsers. Anything else needs `CATALOG_API_TOKEN`. The full description is in [`openapi.json`](./openapi.json).

| `GET /v1/products` | |
| --- | --- |
| `category`, `group`, `room`, `source` | Comma-separated. Rooms are the kinds a floor plan has, such as `kitchen`. |
| `q` | Full-text search over title, brand, category (with synonyms: "couch" finds sofas) and description. |
| `minPrice`, `maxPrice`, `currency` | In the main unit, such as dollars. Not converted. |
| `maxWidth`, `maxDepth`, `maxHeight` | In centimetres. |
| `inStock` | `true` or `false`. |
| `sort` | `newest` (default), `relevance` (default with `q`), `price_asc`, `price_desc`, `name`. |
| `limit`, `offset` | 1 to 100 (default 24), and where to start. |

Size, price, currency and stock are judged **on the same option**: `inStock=true&maxPrice=4000` never returns a sofa whose only option under $4,000 is sold out. `matchingVariantIds` says which options qualified. Unknown or empty options are refused with a `400`.

- `GET /v1/products/:id`: anything ever published, including delisted products.
- `GET /v1/categories`: every category with its count.
- `GET /v1/sources`: each store's last run, next run and coverage.
- `POST /v1/refresh`: ask the workers to read `{"source":"medley"}`, or everything, soon.
- `GET /health/live`, `/health/ready`, `/health/ingestion`: is it running, can it reach the database, and has every store been read lately. The last is for alerts, not for restarting containers.

**Freshness.** Each copy of the API remembers answers for `CATALOG_CACHE_SECONDS` (120, at most 300), then asks the database again. Answers carry an `ETag`, an `Age` and `Cache-Control: max-age=120, stale-while-revalidate=300`. To share a cache between copies, implement [`ResponseCache`](./src/cache.ts) with Valkey or Redis.

### The contract

[`contract.ts`](./src/contract.ts) describes every answer once, with Zod. `openapi.json` is generated from it (`npm run openapi`, then `npm run lint:fix` in the root of the repo to format it), and the app's client in `src/server/catalog/client.ts` checks answers with it.

## Reading stores safely

- **Manners.** Says who it is, obeys `robots.txt` (a 401 or 403 for it means stay out), waits `CATALOG_REQUEST_DELAY_MS` between requests to a store, and backs off when asked. After five refusals in a row it leaves the store alone until the next run.
- **Nothing disappears by accident.** Products are archived only after a reading that saw everything the store lists. Errors, refusals, missing sitemaps and page limits don't count. If more than half a store's products vanish at once, three complete readings in a row have to agree before it is believed.
- **Leases.** A worker renews its lease while it reads, and every write checks it. If a worker dies, the lease runs out and another takes over; if it was only slow, its late writes are refused.
- **Untrusted input.** Only public internet addresses are contacted, checked again at connection time and on every redirect. Downloads stop at a size limit whatever their headers say. Pictures are identified by content and re-encoded.

## Adding a store

Add it to [`sources.json`](./sources.json). `shopify` stores are read through `/products.json`; `sitemap` stores through their sitemap and schema.org markup. Try it with `npm run scrape -- --source <id>`, then look at its coverage. Taking a store out, or setting `"enabled": false`, archives its products.

| Setting | |
| --- | --- |
| `id`, `name`, `type`, `baseUrl` | Required. The id is lower-case letters, numbers and dashes. |
| `enabled` | `false` stops reading the store and archives its products. Homes that use them still open. |
| `imageRightsConfirmed` | Someone has checked that we may keep copies of this store's pictures. Off by default. |
| `currency` | For prices that don't say. `USD` by default. |
| `defaultUnit` | For sizes that don't say: `in` (default) or `cm`. |
| `detailPages` | Open products' own pages for sizes the listing lacks. Slower: one request per product. |
| `maxDetailPages` | The most of those pages per run (150), so a big store fills in over several runs. |
| `sitemaps` | `sitemap` stores only. `/sitemap.xml` by default. |
| `productUrlPattern` | `sitemap` stores only: a regular expression that product addresses match. `/products?/` by default. |
| `maxPages` | `sitemap` stores only: the most product pages to read in a run (2000). |

## Developing

```bash
npm test             # starts its own PostgreSQL; needs neither Docker nor the network
npm run typecheck
npm run openapi      # after changing contract.ts
```

Set `TEST_DATABASE_URL` to use another PostgreSQL. One test needs a real S3 store and is skipped without it: set `S3_TEST_ENDPOINT`, `S3_TEST_ACCESS_KEY` and `S3_TEST_SECRET_KEY`.

`test/fixtures` holds real listings and pages from every store. A page is saved as JSON with its HTML in `html`. Database changes go in a new migration in [`src/migrations`](./src/migrations); never edit one that has been released.

The code follows the repo's rules: run `npm run lint` in the root, after `npm ci` in both places, because some rules need the types of this service's packages. The reasons behind it are in the [design notes](../../docs/design-notes.md#the-furniture-catalog).

Settings are listed in [`.env.example`](./.env.example).
