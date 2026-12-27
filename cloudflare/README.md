# Goat Search — independent engine

This folder contains the first independent search backend. It does **not** query Google, Bing, or another search provider for web results. Pages are discovered by GoatBot, fetched subject to robots.txt, stored in D1, and searched from Goat's own index.

## Deploy

1. Create a Cloudflare D1 database named `goat-search-index`.
2. In its Console, run `schema.sql`.
3. Copy the database ID into `database_id` in `wrangler.toml`.
4. From this folder, run `npx wrangler secret put CRAWL_SECRET` and enter a long random secret.
5. Run `npx wrangler deploy`.

The Worker exposes:
- `GET /api/health` — engine/index status
- `GET /api/suggest?q=start` — suggestions from popular searches and indexed titles
- `GET /api/search?q=your+query` — searches Goat's own D1 index
- `POST /api/crawl` — authenticated crawl batch; send `Authorization: Bearer YOUR_SECRET`

A scheduled crawl runs every 15 minutes. The starter seeds are configured in `wrangler.toml`; change `SEED_URLS` to add starting sites.

## Current scope and limitations

This is the first crawler/index version, not a full-scale web index. It follows same-host links up to depth 2, applies a basic robots.txt allow/disallow check, spaces requests to each host, and indexes HTML pages. Search currently uses D1 text matching and title/description weighting. A production public search engine needs stronger robots parsing, canonical URL handling, duplicate detection, language detection, better ranking, abuse controls, and much larger crawl infrastructure.

The existing React UI/server in the repository is not yet switched to this API. That integration is the next step after the Cloudflare Worker and D1 database are deployed.
