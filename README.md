# ScrapeWebsite — Search & Source Intelligence

React frontend and Cloudflare Pages Functions. The homepage is now a search workspace; `/scrape` preserves the original detailed crawler. The search API requires no paid search API key for built-in providers.

## Run and deploy

Use Node.js 22. From the project root:

```sh
npm ci
npm run test:search
CI=true npm test -- --watchAll=false
npm run build
npx wrangler pages dev build
```

Use the Pages dev URL, not the standalone React development server, to test Functions. Deploy to your existing Cloudflare Pages project using `npx wrangler pages deploy build --project-name scrapewebsite`, or connect your Git repository with build command `npm run build` and output `build`. Existing KV/D1 bindings in `wrangler.toml` were preserved. Confirm they belong to your account. `_routes.json`, `_redirects` and `_headers` are now named correctly for Pages.

## Search coverage

| Category | Built-in source(s) |
|---|---|
| All | Wikipedia, Crossref, GitHub, npm, Hacker News, GDELT, Internet Archive, plus optional web sources |
| Web | Wikipedia, optional local index and optional metasearch |
| Research | Crossref |
| Code | GitHub and npm |
| News | Hacker News and GDELT |
| Archive | Internet Archive metadata |
| Shopping | Optional eBay Browse API (existing `EBAY_BEARER_TOKEN`) |

These are real source-specific results, not a complete independent internet index. Public endpoints may rate-limit, change, or return fewer matches. News indexing time is not a publication date. Internet Archive metadata search is not full-text search of all archived websites. Missing shopping configuration yields an explicit empty-source state; no invented product listings. The search UI fetches one bounded snapshot, and paginates/filter sources locally without additional upstream requests.

### Optional broad web metasearch

For more general web coverage, configure `SEARXNG_URL` as the **full HTTPS search endpoint** of a SearXNG instance you operate or are authorized to use, for example `https://search.example.com/search`. Enable JSON output on the instance; test `format=json` before deployment. The backend calls that single configured host, not a user-supplied URL. No bundled instance or automatic public-instance scraping is provided. Respect upstream engine terms, rate limits, and operator permissions. Optional `EBAY_BEARER_TOKEN` enables real shopping results; keep this value in a Cloudflare secret and rotate before expiry.

### Optional independently owned search index

A dedicated D1 FTS5 index can supplement the provider results with authorized documents. It is optional and does not reuse your community or router databases.

1. Create a separate D1 database: `npx wrangler d1 create scrapewebsite-search`.
2. Add its real database ID to `wrangler.toml`:
   ```toml
   [[d1_databases]]
   binding = "SEARCH_INDEX"
   database_name = "scrapewebsite-search"
   database_id = "REPLACE_WITH_REAL_ID"
   ```
3. Apply schema: `npx wrangler d1 execute scrapewebsite-search --remote --file=migrations/search-index.sql`.
4. Make an authorized JSON catalog, e.g. `[{"url":"https://example.com/guide","title":"Example guide","description":"Public page summary","publishedAt":"2026-01-01"}]`.
5. Generate SQL locally: `node scripts/import-search-index.mjs catalog.json > index-import.sql`. Review it, then import with `npx wrangler d1 execute scrapewebsite-search --remote --file=index-import.sql`.

This is an operator-managed index, not an autonomous web crawler. Update the catalog periodically. Only index content you have permission to use; honor robots rules and site terms. The optional index uses bound FTS query parameters and ranks matching records alongside live providers.

## Search API

```sh
curl -X POST https://YOUR-PAGES-HOST/api/search \
  -H 'Content-Type: application/json' \
  -d '{"query":"randomx mining -gpu","category":"all","sort":"relevance","page":1,"limit":20}'
```

Parameters: `query` (1–300 characters), `category` (`all`, `web`, `research`, `code`, `news`, `archive`, `shopping`), `sort` (`relevance`, `newest`, `title`), `site` (domain), `since` (YYYY-MM-DD, publication date only), `page`, `limit` (1–400). Query supports `site:example.com`, quoted exact phrases, and `-excluded` terms. Domain, phrase, and exclusion filters operate on returned candidate text/URLs; they do not guarantee complete upstream coverage. Result totals are the deduplicated, filtered candidate set, not an estimate of the whole web. Ranking weights title, description, URL token overlap, exact query, and provider rank. Provider failures are isolated and shown in results; all-provider failure returns 503. Search results are rendered as text, never raw HTML. API responses are not publicly cached by default. `SEARCH_CACHE=true` optionally enables 180-second edge caching of complete successful query snapshots; enable only if appropriate for your privacy policy.

## Production checklist

- Configure Cloudflare WAF / rate limiting for `/api/search`, `/api/query-scrape`, `/api/scrape` and `/api/batch-scrape` before public launch. Apply access control to private or administrative APIs, including existing router/community endpoints. No WAF rule has been deployed by this archive.
- The new search endpoint only queries fixed upstreams and an optional operator-configured endpoint, with 6.5-second per-provider fetch deadlines, 2 MB response caps, 8 KB request limits, and no automatic redirects.
- Shared direct scraper validation now rejects IP literals, credentials, nonstandard ports and obvious internal hostnames; validates every redirect and caps redirect hops. DNS rebinding is not fully addressed by hostname checks; enforce network-level egress controls or restrict crawl targets to approved domains when operating publicly. Existing other legacy proxy endpoints have not undergone a full security audit.
- The previous auto-loaded router request mirroring script and global request recorder are disabled for privacy. The legacy files and routes remain for compatibility, but are not enabled on page load. Search queries can appear in the address bar/browser history and are sent to selected upstreams; publish an appropriate privacy notice and review Cloudflare logging configuration. Remove obsolete provider secrets in the Pages dashboard; no paid search provider implementation is retained.
- Test live provider responses, build output, real Cloudflare bindings, mobile layout, and rate limiting in staging before exposing traffic. The included backend tests use mocked responses, not live provider calls.
