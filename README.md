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
| Web | Wikipedia, Open Library, optional local index and optional metasearch |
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
- The new search endpoint only queries fixed upstreams and an optional operator-configured endpoint, with 6-second per-provider deadlines and 13.5-second overall search budget, 2 MB response caps, 8 KB request limits, and no automatic redirects (at most two explicit same-origin HTTPS redirect hops).
- Shared direct scraper validation now rejects IP literals, credentials, nonstandard ports and obvious internal hostnames; validates every redirect and caps redirect hops. DNS rebinding is not fully addressed by hostname checks; enforce network-level egress controls or restrict crawl targets to approved domains when operating publicly. Existing other legacy proxy endpoints have not undergone a full security audit.
- The previous auto-loaded router request mirroring script and global request recorder are disabled for privacy. The legacy files and routes remain for compatibility, but are not enabled on page load. Search queries can appear in the address bar/browser history and are sent to selected upstreams; publish an appropriate privacy notice and review Cloudflare logging configuration. Remove obsolete provider secrets in the Pages dashboard; no paid search provider implementation is retained.
- Test live provider responses, build output, real Cloudflare bindings, mobile layout, and rate limiting in staging before exposing traffic. The included backend tests use mocked responses, not live provider calls.

## Search API v2.2.0 — Cloudflare 503 repair

The previous implementation set `redirect: "error"` for every provider fetch. The configured compatibility date is 2026-06-22, before Cloudflare enables this mode by default on 2026-12-22. Without the opt-in flag, fetch may reject before contacting the provider. Version 2.2.0 uses `redirect: "manual"`, validates each hop, permits only same-origin HTTPS redirects, and blocks redirect loops. No change to the project's compatibility date or bindings is necessary.

- Up to five concurrent providers, a six-second provider deadline, and a 13.5-second overall deadline.
- Wikipedia Action API fallback; Open Library is an additional independent source.
- Structured per-provider error reasons, request IDs and API version; HTTP 200 for partial success, HTTP 503 only when every selected provider fails. Real upstream outages are not disguised as successful searches.
- GET `/api/search` reports `version: "2.2.0"`. Confirm this after redeployment, then test a POST.

```bash
npm ci
npm run test:search
npm run build
npx wrangler pages deploy build --project-name scrapewebsite
```

From the project root, deploy both the static build and Pages Functions (the `functions/` directory must be present). For Git-connected builds use the repository root and output directory `build`. Keep existing secrets and bindings in Cloudflare.

```bash
curl -i https://scrapewebsite.pages.dev/api/search
curl -i https://scrapewebsite.pages.dev/api/search -H 'Content-Type: application/json' --data '{"query":"RandomX","category":"code","limit":10}'
```

If a genuine outage remains, inspect `sources[].reason`, `sources[].httpStatus`, and `requestId` in the POST response and look for the corresponding request ID in Pages Functions logs. Search terms and secrets are not emitted in the failure logs. Tests use mocked network responses; production provider connectivity requires a staging or deployed smoke test. The returned archive excludes `.env`, `.git`, and IDE files.

## V3 — Public web proxy and API workbench

The existing `/scrape` page now includes a dedicated workbench above the original search/crawl pipeline. It uses same-origin POST requests to two new Pages Functions. These functions act as a **server-side HTTP proxy**: Cloudflare requests a public destination on behalf of the page and returns a JSON envelope, not executable remote HTML. No third-party proxy provider, browser extension, upstream API key or additional npm dependency is required. This is not an IP-rotation service, VPN, or browser automation service.

### Use the workbench

1. Enter a public website URL in **Proxy page inspector**, or select **Use current crawl URL**.
2. Enable JavaScript inspection if desired, then select **Fetch & discover**. View source HTML, readable text, headings, structured JSON/JSON-LD, links, images, scripts, headers and redirects. The page parser uses Cloudflare HTMLRewriter in production; the existing lightweight extraction is a fallback for local Node testing. JavaScript is scanned as text, never executed.
3. Review the discovered API references (URL, method hint, source, confidence). They are *unverified* until you explicitly test one; literal strings do not establish public authorization. Only use endpoints intended for anonymous read-only access. Select **Load GET** to populate the request builder, or paste a documented public endpoint.
4. Add optional JSON query parameters and select **Send public GET request**. Inspect status, response body and selected headers. Export the inspection or response to a JSON file. A 401/403/429 is reported and never retried through alternate identities or bypass mechanisms.
5. To calculate data, use a JSON path (`items.0.price`, `items.*.price`, or blank for the root) and operation `select`, `count`, `sum`, `average`, `min`, or `max`. Numeric operations accept finite JSON numbers, not numeric strings. No `eval`, arbitrary code execution, or mutation calls are provided.

### Function contracts

`POST /api/web-proxy`

```json
{"url":"https://example.com/","scanScripts":true}
```

Returns `ok`, `version`, `transport`, `page` (status, finalUrl, headers, redirects, bytes, kind, text, jsonValid, jsonData, elapsedMs, truncated), `document`, `candidates`, `scannedScripts`, and `warnings`.

`POST /api/public-api`

```json
{"url":"https://api.open-meteo.com/v1/forecast","method":"GET","params":{"latitude":34.37,"longitude":-89.52,"hourly":"temperature_2m"},"operation":"average","path":"hourly.temperature_2m"}
```

Returns `ok`, `version`, `transport`, `page`, `computation`, `computationError`. `ok` means the tool completed, not that the upstream server returned a 2xx or valid JSON; always check `page.status`, `page.upstreamOk`, `page.jsonValid`, and `page.truncated`. These examples are illustrative and are not live service availability tests. To discover instead of request, pass `action: "discover"` to `/api/public-api` with a website URL.

### Deployment and network safety

Deploy using the original Cloudflare Pages project, build command `npm run build` and output directory `build`. Keep the `functions/` directory at the project root. The existing `public/_routes.json` already includes `/api/*`, so no route manifest change is required. `npm run start` alone serves React, not Pages Functions; use `npx wrangler pages dev build` after building to run the UI and server together. Existing bindings and secrets for legacy routes are still required where applicable.

For a public-facing deployment, protect `/api/web-proxy` and `/api/public-api` with Cloudflare Access or equivalent authorization and rate limiting before enabling general destination access. The tool is an outbound fetch capability, and origin checks alone are not authentication. The new functions support these optional controls:

- `PUBLIC_SCRAPE_ENABLED=false` disables the new routes.
- `PUBLIC_SCRAPE_HOSTS=example.com,api.open-meteo.com,*.example.org` restricts outbound destinations and redirects to a comma-separated allowlist; use explicitly trusted domains in production. If unset, public DNS destinations are eligible.
- `PUBLIC_SCRAPE_RATE_LIMIT` optionally binds a Cloudflare rate limiter exposing `.limit({key})`; configure it in the deployment if supported, or use WAF rate limiting. It is not provisioned automatically by this source archive.

The routes accept only anonymous GET upstream; no custom request headers, credentials, cookies or request bodies are forwarded. Input is capped at 16 KiB; response bodies are capped at 1 MB per fetch, redirects at 3 per resource, JS inspection at 3 same-origin scripts, and the request deadline at 18 seconds. The proxy rejects IP literals, local/internal names, nonstandard ports, credential-like query parameters, private/reserved DNS addresses, HTTPS downgrades and self-targets. DNS checks are performed through public DNS-over-HTTPS, **but they do not pin Cloudflare's subsequent outbound DNS resolution**, so they are defense in depth, not a complete DNS-rebinding guarantee. For untrusted arbitrary destinations use a separately isolated egress service with DNS/IP pinning or restrict to trusted hosts. Respect website terms, published API limits and applicable permissions. Static inspection cannot see all runtime-generated URLs; it does not solve login gates, CAPTCHA, or anti-bot challenges.

### Local verification

```sh
npm ci
npm run test:server
npm run build
npx wrangler pages dev build
```

`npm run test:public-web` runs the dedicated proxy/API tests. The tests use mocked upstream and DNS responses; production Cloudflare HTMLRewriter and live network behavior require deployment testing. The original `.env` and Git history are intentionally not included in the V3 distribution; use the existing environment configuration and Cloudflare secrets rather than committing credentials.

## V4 — Deep API discovery and rendered sniffer

The existing V3 proxy and anonymous GET/JSON computation engine are preserved. The Scrape page now includes a **Deep static discovery** switch and **Rendered API sniffer** button. No extra dependency is required for the Pages Functions or React workbench.

### Deep static discovery

`POST /api/web-proxy` with `{"url":"https://your-site.com/","scanScripts":true,"deepScan":true}` examines source HTML, data attributes, embedded JSON, API-like literals, simple constant concatenations/template strings, `new URL`, fetch/axios/XHR/WebSocket/EventSource references, same-origin module imports and explicitly linked service-worker scripts. It also examines embedded `sourcesContent` in up to two explicitly linked same-origin source maps. It does not execute downloaded code, guess source-map URLs, retrieve arbitrary original source files, or extract credentials. Static expressions are conservative heuristic matching, not a complete JavaScript AST interpreter. References are unverified and can include false positives. Only existing safe public GET request functionality is used for replay; other methods are displayed as evidence, not automatically executed.

Deep scanning is bounded by seven scripts, two maps, 12 upstream HTTP requests including redirects, one MB per response and the existing 18-second timeout. Some pages will exceed those limits. Cross-origin script fetching is not enabled. Provenance and HTTP method are retained; query strings are not stripped during deduplication. Credential-like query URLs and obvious sensitive routes are excluded from the new discovery engine. The existing raw source inspector still displays upstream public HTML as received; handle exports responsibly.

### Cloudflare rendered API sniffer

Set `BROWSER_SNIFFER_HOSTS` as a comma-separated list of exact HTTPS hostnames you own or are authorized to test (no wildcards). It is disabled by default. Configure the existing `CLOUDFLARE_ACCOUNT_ID` and `CLOUDFLARE_BROWSER_TOKEN` secrets; optionally configure `PUBLIC_SCRAPE_HOSTS` to restrict static requests and `PUBLIC_SCRAPE_RATE_LIMIT` if available. Protect the routes with Cloudflare Access and appropriate rate limiting before exposing the service. The existing Browser Run snapshot route is reused; its network environment is managed by Cloudflare, and the host allowlist checks the initial and reported final page URL, not every browser subresource or redirect. Do not use it for untrusted browser targets. One snapshot per invocation is requested, with the existing rate-limit retry behavior. Browser quotas apply.

`POST /api/api-sniffer` with `{"url":"https://your-site.com/"}` returns endpoint candidates, coverage and warnings, not a screenshot. Rendered inspection traverses regular DOM, open shadow roots, accessible same-origin frames, data attributes, embedded JSON and text, and browser Resource Timing entries (fetch/XHR/beacon and API-looking resources). Resource Timing is not live interception: HTTP methods, POST bodies, WebSocket frames and all resource requests are not available via this path. The snapshot may omit late requests or fail to inject the script. Closed shadow roots and cross-origin frame contents are not accessed. No login or challenge bypass is attempted.

### Optional local Playwright collector (Windows PowerShell)

```powershell
npm ci
npm install --no-save --package-lock=false playwright
npx playwright install chromium
$env:SNIFFER_ALLOWED_ORIGINS = "https://your-site.com"
npm run sniff:browser -- https://your-site.com/ capture.json
```

Add explicitly authorized HTTPS origins separated by commas when a site uses multiple API/static origins. The optional CLI attaches request/response listeners before navigation and records method, resource type, URL and available response status/content type, plus DOM and resource timing references. It uses a fresh anonymous context, blocks service workers, redirects, WebSocket connections and non-GET/HEAD requests; attempted calls are labeled separately. It does not collect cookies, auth headers, request/response bodies or socket messages. Do not run on sites you do not have permission to test; the origin allowlist is not a substitute for a network-level egress firewall. The local report can be imported into the Scrape page using **Import local Playwright capture**. The CLI is optional and is not deployed to Pages. It requires a recent Playwright release supporting `routeWebSocket`.

### Verification

`npm run test:server` covers original search and proxy functionality, deep discovery, bounded script/import/map traversal, sanitized references and mocked rendered endpoint integration. The browser snapshot test uses simulated Cloudflare output; actual Cloudflare rendering, Playwright execution and the full React build require installed dependencies and a configured environment. No live site was crawled during verification.
