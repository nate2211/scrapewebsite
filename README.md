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

## V5 — Public web proxy and API workbench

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

The routes accept only anonymous GET upstream; no custom request headers, credentials, cookies or request bodies are forwarded. Input is capped at 16 KiB; response bodies are capped at 1 MB per fetch, redirects at 3 per resource, basic JS inspection at 3 same-origin scripts, deep inspection at 18 scripts plus bounded linked assets, 32 upstream HTTP attempts total, and the request deadline at 25 seconds. The proxy rejects IP literals, local/internal names, nonstandard ports, credential-like query parameters, private/reserved DNS addresses, HTTPS downgrades and self-targets. DNS checks are performed through public DNS-over-HTTPS, **but they do not pin Cloudflare's subsequent outbound DNS resolution**, so they are defense in depth, not a complete DNS-rebinding guarantee. For untrusted arbitrary destinations use a separately isolated egress service with DNS/IP pinning or restrict to trusted hosts. Respect website terms, published API limits and applicable permissions. Static inspection cannot see all runtime-generated URLs; it does not solve login gates, CAPTCHA, or anti-bot challenges.

### Local verification

```sh
npm ci
npm run test:server
npm run build
npx wrangler pages dev build
```

`npm run test:public-web` runs the dedicated proxy/API tests. The tests use mocked upstream and DNS responses; production Cloudflare HTMLRewriter and live network behavior require deployment testing. The original `.env` and Git history are intentionally not included in the distribution; use the existing environment configuration and Cloudflare secrets rather than committing credentials.


## V5 — Operator-independent API discovery

The V4 rendered API sniffer, `/api/api-sniffer`, Playwright CLI collector and its npm command were removed. The Scrape workbench no longer uses `BROWSER_SNIFFER_HOSTS`, `SNIFFER_ALLOWED_ORIGINS`, Cloudflare Browser Run credentials or a remote browser service. Browser Run secrets are no longer declared required in Wrangler. The pre-existing separate Browser page and its legacy optional rendering route are retained; those features are not dependencies of the Scrape workbench. Other pre-existing integrations may still need their own credentials.

### Expanded static discovery

```json
{"url":"https://example.com/","scanScripts":true,"deepScan":true,"scriptLimit":18,"inspectFrames":true,"inspectData":true}
```

- Scan 3, 7, 12 or 18 same-origin scripts, including explicit module preloads, script preloads, imports, service-worker registration references and literal JavaScript asset references. Do not execute downloaded code or invent chunk URLs.
- Inspect up to three explicitly linked same-origin source maps, four linked JSON/manifest assets and three explicitly embedded same-origin frame documents, with a shared 32 HTTP-attempt limit including redirects and a 25-second deadline. The frame pass is one level. Responses are capped at 1 MB each. Upstream 429 stops the asset passes.
- Find endpoint candidates in embedded JSON, data attributes, templates, simple constant expressions and declarative open shadow markup. The static scan cannot instantiate JavaScript-created shadow roots or observe runtime requests. Relative API references in frame scripts use their owning document base.
- Use the coverage tab to see budgets, discovered script counts, maps, frames, data assets and declarative shadow templates. Coverage is bounded; not every script or request is guaranteed to be discovered.

### Browser-local observations and HAR import

1. **Inspect current tab** walks the ScrapeWebsite tab's ordinary DOM, open shadow roots, declarative open templates and accessible same-origin frames. It reads available Resource Timing entries. It cannot read an unrelated cross-origin target tab.
2. For a permitted public target, open a fresh anonymous tab. The optional **Download local DOM observer** button provides readable standalone JavaScript that you may inspect and execute in that target's developer console. It downloads a JSON report on the target tab without uploading or sending any request. Import the report in the workbench. No service credentials or installation are needed. Do not run on authenticated pages. Closed shadow roots and cross-origin frames cannot be inspected.
3. To see actual browser request methods/statuses, use the target tab's DevTools Network panel, reload, and export a HAR (prefer sanitized HAR). Import locally via **Import HAR / observation JSON**. This is imported recorded evidence, not live interception from the ScrapeWebsite origin. The importer retains URL paths, method, status, resource type and timing, omitting query strings, headers, bodies and cookies; URLs may still contain sensitive identifiers in their paths, so use anonymous public sessions and review before sharing. Import does not upload the file. The cap is 10 MB and 500 candidate rows. Use Clear evidence to reset the import.
4. Static candidates, browser-local Resource Timing and imported HAR are distinguished from anonymous access verification. Only manually selected GET/unknown candidates are eligible for the public GET builder. No arbitrary replay, authenticated session forwarding or WebSocket message capture is implemented. Query values removed from imported evidence must be entered manually if needed for a documented public API.

### Verification

`npm run test:server` covers existing search, proxy, expanded static discovery and browser evidence normalization with mocked upstream responses. Syntax parsing is separate from a full React build. Live browser collection, Cloudflare deployment and production HTMLRewriter behavior require local/deployed testing.

## V5.1 — Cloudflare production build hotfix

Fixed the React App ESLint `no-restricted-globals` error in `src/utils/pageObservation.mjs` by using `window.location.origin` for the same-origin iframe comparison. The downloadable observer is regenerated from the corrected module. Removed the unsupported top-level `[secrets]` table from `wrangler.toml`; retain existing secret values (including `YOUTUBE_API_KEY` for the legacy YouTube integration) in Cloudflare Pages project settings. KV and D1 bindings are unchanged. No ESLint rules were disabled and package dependencies were not changed.

Run `npm ci`, `npm run test:server`, then `npm run build` before deploying. The production dependency installation and build were not verified in the hotfix environment. The dependency vulnerability warnings in the deployment log are separate from the compilation error and require a dedicated dependency audit.

## V6 — Anonymous JSON API discovery

The API workbench defaults to concrete GET references rather than mixing manifests, POST calls and uncertain methods into the main list. All references remain available for inspection. Static discovery recognizes explicitly typed JSON data links, same-origin published OpenAPI 3 JSON documents linked with `rel="service-desc"`, and OpenAPI JSON documents entered directly as the scrape URL. Only concrete documented GET operations whose security declaration allows anonymous access, whose same-origin server URL is concrete, and which do not require parameters or a body are extracted. Documentation is evidence, not live verification. OpenAPI YAML, templated URLs, external API servers and unresolved references are not expanded.

Use **Test public GET** on a candidate only when it is intended for anonymous read-only access. After confirmation the existing public API route sends a single credential-free GET (bounded redirects still apply). Results classify anonymous JSON, metadata JSON, JSON error, HTML, invalid/truncated data, HTTP error, rate limit or access denial. The verified view means only that a valid JSON response was returned without credentials; it is not a guarantee of authorization, availability, public-use rights, or meaningful product data. No automatic replay of unknown methods, authenticated calls, guessed paths or POST requests is added. The existing public request builder still supports user-provided query parameters and JSON computations.

Static scan coverage warns when the initial HTML is truncated, cross-origin scripts are skipped or no same-origin scripts are scanned. Existing request limits, DNS checks, optional deployment controls and same-origin asset restrictions are retained. Cross-origin live network interception is not possible from a normal browser tab. Depop was not live-tested and no anonymous Depop catalog API is asserted.

Validation: `npm run test:server` passed 54 tests in the packaging environment. Full React build and Cloudflare deployment were not executed there.

## V7 — Multi-page public proxy discovery

The new **Crawl & discover** workbench action calls `POST /api/site-crawl` with the final canonical website URL and configurable budgets, for example:

```json
{"url":"https://example.com/","maxPages":4,"maxDepth":2,"scanScripts":true,"scriptLimit":3,"inspectData":true}
```

- Prioritizes explicitly linked documentation and pagination (`rel=next`), then ordinary same-origin navigation links. Limits: 1–6 pages, depth 0–3, 1–5 scripts per page, 27 recorded fetches including robots.txt, with the underlying 32 HTTP-attempt limit (including redirects) and 25-second deadline. A page with many assets may exhaust the budget before all pages are visited. The crawler does not submit forms, invent routes, or follow arbitrary query variants. Use the final canonical URL rather than a URL that redirects to a different origin.
- Checks robots.txt before traversal and checks each request/redirect against the origin and applicable rules. Stops on inaccessible or unreadable robots.txt (except 404/410), upstream denial, throttling or service unavailable; if a crawl delay is specified it declines the rapid crawl. Respects navigation nofollow markers. It is not a full standards-complete robots parser. Public hosting still requires outbound isolation and rate limiting.
- Reuses fetched asset responses within one crawl, combines candidate evidence, ranks documented GET references above weak literals, and returns visited pages, a navigation graph, response trace and coverage. The trace records terminal proxy responses, not every DNS lookup or redirect hop. It is not packet capture or third-party browser request interception.
- Discovers explicit JSON alternate links in HTTP Link headers and HTML, plus published OpenAPI descriptions. Explicitly linked JSON assets may be fetched during discovery; responses classified as anonymous JSON are marked observed and include a compact data-shape summary. Unknown routes and undocumented API references are not automatically probed. The existing manual public GET builder is retained.
- Adapted ideas from the supplied Python submanagers: NetworkSniffer header and JSON mining, bounded AccessibilityManager link extraction, response memoization, relation budgets and candidate ranking. The browser instrumentation, authenticated state, packet capture, signature removal, host swapping and access-denial retry features were not ported. Browser-local HAR and open Shadow DOM tools are unchanged.

No new npm dependencies. `npm run test:server` passed 61 tests (54 existing, 7 new). Changed server modules passed Node syntax checks and the updated React component passed TypeScript JSX syntax parsing. Full production build, Cloudflare runtime and live Archive.org behavior were not verified in the packaging environment.

## V8 — Proxy Inspector (replaces the separate V7 crawler panel)

Open Scrape → **Proxy Inspector**. One URL, one action, and shared settings now drive both the previous single-page inspector and the multi-page crawler. Turn off **Crawl linked pages as part of inspection** to inspect only the initial page. Crawl results are shown in the same inspector; select a visited page and inspect its retained source, text, structured-data preview, links, images, headings, headers, scripts, data assets, frames, and coverage. Export the entire collected report. The public GET builder and browser-local evidence tools are retained.

The following V8 ceilings supersede the earlier V7 limits: 20 pages, depth 6, 36 scripts, 6 linked source maps, 10 JSON assets, and 6 embedded frames per page; 40 target attempts including redirects and robots.txt, 48 total outbound calls including DNS, 2 MB per response and 12 MB aggregate response bytes. The UI exposes these settings, with conservative defaults. The 25-second deadline remains. Some request slots are reserved for remaining page navigations; all asset limits are ceilings, not promises. Source retention is selectable up to 500,000 characters per page and capped at 2 million characters across the report. Other page fields have their own preview limits. The HTML and script scanner can inspect up to 2 MB of fetched text; browser-local evidence retains its existing independent limits.

Use `POST /api/web-proxy` with `action: "crawl"` for traversal or `action: "discover"` for single-page inspection. The old `/api/site-crawl` route remains compatible. Example:

```json
{"url":"https://archive.org/","action":"crawl","maxPages":12,"maxDepth":4,"scanScripts":true,"deepScan":true,"scriptLimit":18,"mapLimit":3,"dataLimit":6,"frameLimit":3,"inspectData":true,"inspectFrames":true,"requestLimit":40,"responseBytes":2000000,"totalBytes":12000000,"contentChars":250000}
```

Crawls use the final canonical origin, follow published same-origin navigation and pagination links, respect robots.txt, and stop on upstream denials/throttling. No guessed endpoints, credential replay, or remote browser service. The proxy trace records proxy requests only, not arbitrary browser traffic. Anonymous JSON observations do not establish permission for unrestricted use. Configure deployment rate limits and isolated egress for a public proxy.

Validation: `npm run test:server` (66 tests), including V8 route dispatch, larger budgets, navigation reserve, per-page content, and byte limits. JSX parsed with TypeScript's JSX parser. Full CRA production build and live Cloudflare execution were not verified in this environment.

### V8.1 — robots.txt retrieval hotfix

The unified Proxy Inspector uses a text-oriented robots.txt request and supports narrowly scoped canonical www/apex and HTTP-to-HTTPS robots redirects. If the policy is fetched at the canonical origin, traversal starts at that origin. Missing robots.txt (404/410) permits traversal; denied, throttled, unreadable, or failed policies stop it. Reports include `coverage.robots`, `requestedSeed`, `effectiveSeed`, failed-request counts, and DNS/redirect/fetch failure stages. No credentials, access bypasses, or arbitrary cross-origin redirects were added. The full Cloudflare production build and live target behavior still require deployment verification.

## V9 — Parameter-aware Proxy Inspector

V9 retains the V8.1 unified crawl, robots diagnostics, request budgets and browser-local evidence tools. It adds request definitions to the existing discovery report and public GET workbench:

- Published OpenAPI 3.x GET operations may have required scalar path and query parameters, optional defaults, descriptions and documented examples. Same-document reusable `components.parameters` and scalar `components.schemas` references are supported; external, recursive or unsupported references are skipped. The API's security declaration must permit anonymous access. Cross-origin servers in specifications are not followed automatically.
- Simple explicit static GET call sites can supply inferred templates: direct template literals, simple string concatenation, `encodeURIComponent` on a variable, and a uniquely declared literal URL prefix in the same source. This is a bounded heuristic, not a complete JavaScript parser or runtime trace. Static definitions have unknown authentication and are not evidence of public access. Complex wrapper clients, arbitrary function bodies, dynamic hostnames, private/account identifiers and credential-like inputs are not reconstructed.
- A definition has `urlTemplate`, `parameters` (name, location, required, type, optional default/example), `authentication`, and `requestComplete` fields. For dynamic path definitions, the internal `url` includes a non-sendable placeholder. The request endpoint rejects these placeholders. Concrete URL generation requires user-supplied public identifier values; documented examples are shown, not guessed or automatically tried. No endpoint probing is triggered by discovery.
- **Configure GET** opens the parameter form; after completing it, **Use generated URL** loads the existing public GET builder. Sending a request remains a separate action. Only concrete responses that return valid anonymous data JSON are shown as tested responses. A successful response does not establish unrestricted permission to use an API.
- Definitions are ranked ahead of weaker literal references so low-confidence references cannot crowd out documented definitions at the 300-candidate ceiling.

Example illustrative client source (not a verified third-party endpoint):

```js
const BASE = 'https://public.example.com/v1/items';
fetch(BASE + '/' + encodeURIComponent(identifier) + '?size=' + size);
```

The generated form asks for `identifier` (path) and `size` (query). The source's actual runtime inputs and anonymous availability remain unknown. Supply values from public documentation or public item pages you are permitted to inspect.

Validation: `npm run test:server` (81 tests), including 10 new template and builder tests; JSX syntax checked using TypeScript transpilation. The full CRA production build and live Cloudflare deployment were not run in the editing environment. No new dependencies.

## V10 – expanded Proxy Inspector

- Crawl defaults: 20 pages, depth 6, 40 target attempts. The actual number depends on published eligible links, robots.txt, rate limits, redirects, time and byte budgets. A page count is a target, not a guarantee. Published same-origin sitemaps (robots.txt, HTML or Link header) are used when the navigation frontier is exhausted. Up to four advertised sitemap documents are read; linked sitemap indexes are supported. Additional same-origin page URLs can be entered manually. No guessed routes or automatic undocumented API probing.
- Public navigation filters recognize explicitly linked browsing/search/pagination parameters. The report records examined/accepted links, duplicates, blocked URLs, depth and nofollow restrictions, sitemap results and failed pages. Failed and duplicate-final responses do not count toward completed pages. Proxy trace includes method, response type, status, redirects, elapsed time and request type. Retains page-specific CSS resources and stylesheet scans. All network/byte limits and existing public DNS validation remain active.
- Static CSS references: inline CSS, linked stylesheets and published same-origin CSS imports; `srcset`, `data-srcset` and common URL-bearing attributes. Style fetches consume the same shared budget as scripts and pages. Asset URLs are recorded, not automatically fetched merely because they appear in CSS or srcset. The candidate merger supports 2,000 entries.
- Browser-local observation defaults: 2,000 rows, 30,000 nodes, depth 12 (open shadow/template/frame nesting), 15,000 JSON values, 500,000 characters per string, 4,096-character URLs, 5,000 Resource Timing records. The UI exposes configurable bounded limits. CSSOM inspection is limited to accessible same-origin sheets. Closed roots are not recoverable via `getRootNode()` and are not traversed.
- Timed local Fetch/XHR observation (default 20 seconds, up to 60 seconds) records actual calls made after hooks are installed. It forwards existing calls unchanged and restores originals on stop/cancel. Only URL metadata, methods and available HTTP statuses are collected; no bodies, auth headers, cookies, or query values. Credential-like URLs are filtered. Optional same-origin Cache API inventory is disabled by default; opt in only in a fresh anonymous authorized tab. Cache request URL metadata only, never cache names or response bodies. Cache keys do not establish anonymous public API access. Imported observations with query values omitted cannot be loaded directly as complete GET requests.
- External websites: download the configured local observer and run in a fresh anonymous tab on a site you are permitted to inspect, interact normally for the selected duration, and import the downloaded JSON. HAR import remains available. The server proxy cannot see third-party browser traffic, and browser-local hooks are not full interception (workers, earlier calls and inaccessible frames are not covered). No Cloudflare Browser Run or Playwright required.
- Regression verification: 90 Node tests pass, including a mocked 20-page sitemap-assisted crawl, CSS/srcset, large candidate limits, deeper shadow roots, live method/status collection and restoration, cache metadata and standalone observer syntax. JSX parsed using TypeScript parser; full CRA production build/live Cloudflare not verified in this environment.
