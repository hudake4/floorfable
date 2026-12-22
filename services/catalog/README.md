# Furniture catalog service

Reads furniture stores in the background, keeps what it finds in a saved catalog, and answers our own app's questions from that catalog. Nobody waits for a store: the API only ever reads what is already saved.

```bash
npm run catalog                       # start the service (reads stores in the background and serves the API)
npm run catalog:scrape                # read every store once, print what happened, and stop
npm run catalog:scrape -- --source medley
```

It needs Node 22.18 or later, like the rest of the project, and no extra packages. It starts on http://127.0.0.1:4100 and, the first time, reads every store straight away. A store with plenty of products takes a few minutes, since the service waits a second between requests to the same store. The API answers throughout, with whatever is saved so far.

## What it keeps for each product

| | |
| --- | --- |
| `title`, `brand`, `description`, `url` | Where to send a shopper, and what to show them. |
| `category` | One of the [categories](#categories) below, such as `sofa` or `coffee-table`, and the `group` it belongs to. |
| `price` | The cheapest option, the dearest, the "was" price if there is a sale, and the currency. `null` when the store doesn't print one. |
| `dimensions` | `widthCm`, `depthCm`, `heightCm`, and where they came from. Any can be `null`. See [Sizes](#sizes). |
| `images` | Picture addresses on the store's own servers. We don't copy the pictures. |
| `variants` | The options (a sofa's lengths, a table's finishes) with their own price and stock. |
| `inStock`, `firstSeenAt`, `updatedAt` | |

## The API

For our own servers only. It listens on `127.0.0.1` and refuses browsers on other websites, so call it from server code such as a Next.js route handler, not from the browser. To listen on anything else you must set `CATALOG_API_TOKEN`; callers then send `Authorization: Bearer <token>`.

All answers are JSON. Mistakes get a `400` with a plain explanation, and options it doesn't know are refused instead of ignored, so a typo like `maxWidht` can't quietly return unfiltered results.

### `GET /v1/products`

| Option | Meaning |
| --- | --- |
| `category` | One or more category slugs, comma separated: `sofa,sectional`. |
| `group` | One or more of `seating`, `tables`, `beds`, `storage`, `decor`. |
| `source` | One or more store ids, from `/v1/sources`. |
| `q` | Words to look for in the title, brand and category. Every word has to match. |
| `minPrice`, `maxPrice` | In dollars (or the currency's main unit). Products with no price are left out when either is used. |
| `maxWidth`, `maxDepth`, `maxHeight` | In centimetres. Only products whose size is known and fits. |
| `hasDimensions` | `true` for products whose width and depth are both known. |
| `inStock` | `true` or `false`. |
| `currency` | Three letters, such as `USD`. Prices of different currencies aren't converted. |
| `sort` | `newest` (default), `price_asc`, `price_desc` or `name`. |
| `limit`, `offset` | Page size (1 to 100, default 24) and where to start. |

```bash
curl 'http://127.0.0.1:4100/v1/products?category=sofa&maxPrice=5000&inStock=true&sort=price_asc&limit=2'
```

```json
{
  "items": [
    {
      "id": "medley:10433140621360",
      "source": "medley",
      "url": "https://medleyhome.com/products/thatcher-sofa-in-natural-latex",
      "title": "Thatcher Sofa in Natural Latex",
      "brand": "Medley",
      "description": "Modern yet approachable…",
      "category": { "slug": "sofa", "label": "Sofas", "group": "seating" },
      "price": { "amount": 3935, "max": 4995, "compareAt": null, "currency": "USD" },
      "dimensions": { "widthCm": null, "depthCm": 104.1, "heightCm": 76.2, "source": "page" },
      "inStock": true,
      "images": ["https://cdn.shopify.com/…"],
      "variants": [{ "title": "Sofa 72\"", "sku": "thatcher-sofa-72-lw-00952", "price": 3935, "inStock": true }],
      "firstSeenAt": "2026-12-21T21:00:00.000Z",
      "updatedAt": "2026-12-21T21:00:00.000Z"
    }
  ],
  "total": 14,
  "limit": 2,
  "offset": 0
}
```

### Also

- `GET /v1/products/:id` gives one product as `{ "product": … }`. Ids look like `medley:10433140621360`; URL-encode them.
- `GET /v1/categories` lists every category and group with how many products it has right now.
- `GET /v1/sources` lists the stores, how many products each has, and how its last read went (`lastRun`, `lastSuccessAt`, `nextRunAt`, `error`). Look here first when something seems stale.
- `POST /v1/refresh` lines up a read now, instead of waiting. Body `{ "source": "medley" }`, or none for every store. Answers `202` at once; the read happens in the background.
- `GET /health` needs no token. Use it for liveness checks.

List and category answers carry an `ETag` and are remembered in memory until the saved products next change, so asking again is cheap, and `If-None-Match` gets a `304`.

## Categories

27 categories in 5 groups, in [`taxonomy.ts`](./taxonomy.ts):

- **seating:** sofa, loveseat, sectional, armchair, recliner, dining-chair, office-chair, stool, bench, ottoman
- **tables:** coffee-table, side-table, console-table, dining-table, desk, table
- **beds:** bed, mattress, nightstand
- **storage:** dresser, wardrobe, bookcase, tv-stand, cabinet
- **decor:** rug, lamp, mirror

Stores' own product types are a mess (one calls its sale items "Clearance", another files fabric swatches and a shipping fee next to its sofas), so a product's category comes from its **title first**, then the store's product type, then the category trail on its page. The last noun in a name decides ("table lamp" is a lamp, "sofa table" a table) and anything after "with", "in", "+" or "|" is ignored ("Sofa + Ottoman" is a sofa). Covers, swatches, fees, sheets and other things that aren't furniture are left out altogether; the run summary says how many. Tags are deliberately ignored, because stores tag pillows "Sofas" so people find them.

Anything that fits no category is left out too. Change [`taxonomy.ts`](./taxonomy.ts) and its tests to add one; the next read picks it up.

## Sizes

Stores hardly ever publish sizes in their product lists, but their product pages often say them in words (`Overall Depth: 37"`). So for stores with `"detailPages": true`, each read also opens the pages of products that still have no size, up to `maxDetailPages` per read, and takes sizes from the page's markup or, failing that, its text. A product's page is opened once, then again no sooner than two weeks later, so a big store fills in gradually over several reads.

The parser ([`dimensions.ts`](./dimensions.ts)) would rather say nothing than guess:

- It understands `84"W x 36"D x 32"H`, `W 84" x D 36"`, `213 x 91 x 81 cm`, `Overall Width: 84 in`, fractions, and feet, inches, centimetres, millimetres and metres. Everything is stored in centimetres.
- It skips the size of a part: seat, arm, leg, drawer, cushion, box, mattress, clearance.
- When a page lists several lengths to choose from, or two mentions disagree, that dimension is left `null`. A sofa that comes in three lengths has a known depth and height but no width.
- Sizes outside 10 cm to 7 m are thrown away.

`dimensions.source` says where a size came from: `structured` (schema.org markup), `description` (the store's product list) or `page` (words on the product's page). **Treat sizes as best-effort, and check `hasDimensions` before relying on a footprint.** Expect gaps; when a size matters (placing a piece in a floor plan), show where it came from.

## How it keeps the catalog fresh and safe

- **Schedule.** Each store is read every `CATALOG_REFRESH_HOURS` (default 6), one store at a time. A read that didn't finish is retried after `CATALOG_RETRY_MINUTES` (default 30). The schedule is derived from the saved run history, so a restart doesn't re-read everything or forget what is due.
- **Nothing disappears by accident.** A product is hidden only after a read that *finished* and no longer lists it. A read that fails halfway keeps what it saved and hides nothing. A read that comes back with under half of the usual number of products (a blocked or half-broken store) hides nothing either, and says so in `/v1/sources`. Hidden products are kept for 90 days in case the store brings them back.
- **Good manners.** It identifies itself (`FloorfableCatalogBot/0.1`, plus `CATALOG_CONTACT` if set), obeys each store's `robots.txt` and `Crawl-delay`, waits at least `CATALOG_REQUEST_DELAY_MS` (1 second) between requests to the same store, and backs off when a store answers 429 or 5xx. If `robots.txt` can't be read it fetches nothing from that store. `robots.txt` is read again at the start of every read.
- **Saved as it goes.** Products are saved in groups of 100, so the catalog fills while a long read is still running, and it is stored in one SQLite file (`.cache/catalog/catalog.db`), so it is still warm after a restart.

## Adding a store

Add it to [`sources.json`](./sources.json):

```json
{ "id": "medley", "name": "Medley", "type": "shopify", "baseUrl": "https://medleyhome.com", "detailPages": true }
```

| Setting | |
| --- | --- |
| `type` | `shopify` reads the store's public `/products.json`, which every Shopify shop has (try it in a browser). One request per 250 products. `sitemap` is for other stores: it reads their sitemap and opens each product page for its schema.org markup, one request per product. |
| `detailPages`, `maxDetailPages` | Open product pages for missing sizes (see above). Default off, 150 per read. |
| `currency`, `defaultUnit` | What to assume when a store doesn't say: `USD`, and `in` or `cm` for sizes with no unit. |
| `enabled` | `false` keeps it in the list without reading it. |
| `sitemaps`, `productUrlPattern`, `maxPages` | `sitemap` stores only. A pattern like `"/p/"` picks out product addresses. |

Check it first with `npm run catalog:scrape -- --source <id>`. **Before adding a store, make sure you are comfortable with its terms of use.** The service obeys `robots.txt`, but that is not permission. For stores we depend on, an affiliate feed or a partnership is the safer route, and could be added as another adapter in [`adapters/`](./adapters).

## Settings

Set these in the environment or `.env.local`.

| Variable | Default | |
| --- | --- | --- |
| `CATALOG_PORT` | `4100` | |
| `CATALOG_HOST` | `127.0.0.1` | Anything else needs `CATALOG_API_TOKEN`. |
| `CATALOG_API_TOKEN` | none | Callers send it as a bearer token. |
| `CATALOG_DB` | `.cache/catalog/catalog.db` | Put this on a disk that survives restarts. |
| `CATALOG_SOURCES` | `services/catalog/sources.json` | |
| `CATALOG_REFRESH_HOURS` | `6` | |
| `CATALOG_RETRY_MINUTES` | `30` | |
| `CATALOG_REQUEST_DELAY_MS` | `1000` | Least time between requests to the same store. |
| `CATALOG_CONTACT` | none | A web address or email added to the user agent so a store can reach us. |
| `CATALOG_SCHEDULER` | on | `off` serves what is saved and reads nothing. Useful for a second, read-only copy. |

## Known limits

- Sizes come from free text, so some products have none, and a multi-size product's width is usually unknown. Variants don't have sizes of their own yet.
- Prices are shown as printed, with no currency conversion, tax or shipping. Configurable products that print `0.00` have no price.
- Pictures are linked, not copied. If a store moves them they break until the next read.
- One process reads and serves. It uses one SQLite file, so a second copy can serve the same file read-only with `CATALOG_SCHEDULER=off`, but two copies shouldn't both read stores.
- It doesn't log in, run JavaScript or get around blocking: a store that needs any of that isn't supported.

## For developers

```bash
npm test                      # includes this service; no network needed
npm run typecheck
```

The code is plain TypeScript that Node runs directly, so avoid syntax Node can't strip (enums, constructor parameter properties). `runnable.test.ts` checks every file.

| File | |
| --- | --- |
| `main.ts` | Starts everything. |
| `scheduler.ts`, `scraper.ts` | When to read, and how to read one store and update the catalog safely. |
| `adapters/shopify.ts`, `adapters/sitemap.ts`, `adapters/page.ts` | Turn a store into products; read a product page's markup. |
| `normalize.ts`, `taxonomy.ts`, `dimensions.ts` | Clean up a product, name its category, read its size. |
| `http.ts` | The polite fetcher (robots.txt, rate limits, retries). |
| `db.ts` | SQLite storage and queries. |
| `api.ts`, `server.ts` | The API and the HTTP server around it. |
