// ScrapeWebsite marketplace proxy V40 — direct English Mercari + official international storefront adapter; V32 wire contract.
// Inlined from V32 sources. No external imports or runtime code generation.
const __modules = {
"api/marketplace-proxy.js": (exports, __load) => {
"use strict";
Object.defineProperty(exports, "__esModule", { value: true });
exports.onRequestOptions = onRequestOptions;
exports.onRequestGet = onRequestGet;
exports.onRequestPost = onRequestPost;
const route_js_1 = __load("_shared/resale-marketplace-v32/api/market-search/route.js");
const SERVICE = 'scrapewebsite-marketplace-proxy';
const json = (data, status = 200, headers = {}) => Response.json({ service: SERVICE, version: '3.2.0', ...data }, { status, headers: { 'Cache-Control': 'no-store', 'X-Content-Type-Options': 'nosniff', ...headers } });
const providerKey = env => env.MARKETPLACE_PROXY_TOKEN ? String(env.RML_DEPOP_AUTHORIZED_API_KEY || '').trim() : '';
// Paid browser rendering is opt-in and restricted to authenticated proxy calls.
const rendererSetup = env => {
    const missing = [];
    if (String(env.MERCARI_RENDER_ENABLED || '').trim().toLowerCase() !== 'true') missing.push('MERCARI_RENDER_ENABLED=true');
    if (!String(env.MARKETPLACE_PROXY_TOKEN || '').trim()) missing.push('MARKETPLACE_PROXY_TOKEN');
    if (!/^[a-f0-9]{32}$/i.test(String(env.CF_BROWSER_ACCOUNT_ID || '').trim())) missing.push('CF_BROWSER_ACCOUNT_ID (32 hex characters)');
    if (!String(env.CF_BROWSER_API_TOKEN || '').trim()) missing.push('CF_BROWSER_API_TOKEN');
    return { configured: missing.length === 0, missing };
};
const rendererConfig = env => rendererSetup(env).configured ? { account: String(env.CF_BROWSER_ACCOUNT_ID).trim(), token: String(env.CF_BROWSER_API_TOKEN).trim() } : null;
const rakutenConfig = env => env.MARKETPLACE_PROXY_TOKEN && env.RAKUTEN_APPLICATION_ID && env.RAKUTEN_ACCESS_KEY ? {appId:String(env.RAKUTEN_APPLICATION_ID).trim(),key:String(env.RAKUTEN_ACCESS_KEY).trim()} : null;
const authorized = (request, env) => !env.MARKETPLACE_PROXY_TOKEN || request.headers.get('Authorization') === `Bearer ${env.MARKETPLACE_PROXY_TOKEN}`;
// Only trusted server clients should have the optional token. No arbitrary URL,
// headers or cookies can be supplied to marketplace upstreams.
async function onRequestOptions() { return new Response(null, { status: 204, headers: { Allow: 'GET, POST, OPTIONS', 'Cache-Control': 'no-store' } }); }
async function onRequestGet({ request, env = {} }) {
    if (!authorized(request, env))
        return json({ ok: false, error: 'Unauthorized' }, 401);
    return (0, route_js_1.GET)(providerKey(env), rendererConfig(env), rendererSetup(env), rakutenConfig(env));
}
async function onRequestPost({ request, env = {} }) {
    if (!authorized(request, env))
        return json({ ok: false, error: 'Unauthorized' }, 401);
    if (!(request.headers.get('Content-Type') || '').toLowerCase().includes('application/json'))
        return json({ ok: false, error: 'Expected application/json' }, 415);
    try {
        return await (0, route_js_1.POST)(request, providerKey(env), rendererConfig(env), rendererSetup(env), rakutenConfig(env));
    }
    catch {
        return json({ ok: false, state: 'internal_error', error: 'Marketplace proxy failed. Retry the same continuation.' }, 500);
    }
}

},
"_shared/resale-marketplace-v32/api/market-search/route.js": (exports, __load) => {
"use strict";
Object.defineProperty(exports, "__esModule", { value: true });
exports.dynamic = exports.runtime = void 0;
exports.GET = GET;
exports.POST = POST;
const analysis_js_1 = __load("_shared/resale-marketplace-v32/lib/analysis.js");
const frontend_marketplaces_js_1 = __load("_shared/resale-marketplace-v32/lib/frontend-marketplaces.js");
const marketplace_source_parsers_js_1 = __load("_shared/resale-marketplace-v32/lib/marketplace-source-parsers.js");
const market_browse_js_1 = __load("_shared/resale-marketplace-v32/lib/market-browse.js");
const route_js_1 = __load("_shared/resale-marketplace-v32/api/zenmarket-search/route.js");
const route_js_2 = __load("_shared/resale-marketplace-v32/api/grailed-search/route.js");
exports.runtime = "edge";
exports.dynamic = "force-dynamic";
const VERSION = "3.2.0";
const MAX_PAGE = 20;
const RAKUTEN_MAX_PAGE = 100;
const MERCARI_MAX_PAGE = 90;
const MAX_BODY = 512_000;
const MAX_SOURCE = 5_500_000;
const ZEN = new Set([ "JDirectItems Auction", "Rakuten Rakuma"]);
const BANDS = [[0, 15], [15, 25], [25, 40], [40, 60], [60, 100], [100, 150], [150, 250], [250, 500], [500, 1000], [1000, 100000]];
// One separate public search per range, then a different public sort. These
// are discovery partitions, never claimed to be the site's cursor pages.
const DISCOVERY = [...BANDS.map(([min, max]) => ({ min, max, sort: "" })), ...BANDS.map(([min, max]) => ({ min, max, sort: "newlyListed" }))];
const reply = (body, status = 200) => Response.json(body, { status, headers: { "cache-control": "no-store", "x-content-type-options": "nosniff", "x-rml-market-search-version": VERSION } });
async function GET(authorizedKey = "", renderer = null, setup = {configured:false, missing:[]}, rakuten = null) {
    return reply({ ok: true, version: VERSION, service: "scrapewebsite-marketplace-proxy", method: "POST", markets: analysis_js_1.MARKETPLACES, apiKeyRequired: false, configuration: { depopCursorFeed: Boolean(authorizedKey), mercariBrowserRendering: Boolean(renderer), mercariRenderingSetup: setup, rakutenOfficialApi: Boolean(rakuten) }, example: { query: "Supreme T-shirt", markets: ["Depop", "Grailed"], page: 1, cursors: {}, seen: {} }, pagination: { pageBase: 1, maximumUpstreamPage: MAX_PAGE, mercariMaximumUpstreamPage: MERCARI_MAX_PAGE, mercariSource: "https://jp.mercari.com/en/search", mercariSort: "created_time", mercariOrder: "desc", mercariPagination: "public page_token", mercariRevision: "V38", mercariAlternateSource: "https://japan.us.mercari.com/en/search", mercariAlternatePagination: "opaque public pageToken", rakumaImageRevision: "V39", rakutenRevision: "V40", rakutenMaximumUpstreamPage: RAKUTEN_MAX_PAGE, rakutenSource: "https://search.rakuten.co.jp/search/mall/", sourceCursor: "Return each source's nextCursor in cursors[market] on the next request." } });
}
async function limitedText(response, limit = MAX_SOURCE) {
    if (!response.body)
        return "";
    const reader = response.body.getReader();
    const decoder = new TextDecoder();
    let size = 0, raw = "";
    try {
        while (true) {
            const { done, value } = await reader.read();
            if (done)
                break;
            size += value.byteLength;
            if (size > limit)
                throw new Error("Response exceeded size limit");
            raw += decoder.decode(value, { stream: true });
        }
        return raw + decoder.decode();
    }
    finally {
        try {
            await reader.cancel();
        }
        catch { }
        reader.releaseLock();
    }
}
class UpstreamError extends Error {
    status;
    constructor(message, status) {
        super(message);
        this.status = status;
    }
}
async function publicText(url, signal, apiKey) {
    const controller = new AbortController();
    const abort = () => controller.abort();
    const timer = setTimeout(abort, apiKey ? 25_000 : 12_000);
    if (signal.aborted)
        abort();
    else
        signal.addEventListener("abort", abort, { once: true });
    try {
        let current = new URL(url);
        let response;
        for (let redirects = 0;; redirects++) {
            response = await fetch(current.toString(), { signal: controller.signal, redirect: "manual", cache: "no-store", headers: { accept: apiKey ? "application/json" : "text/html,application/json;q=0.9", ...(apiKey ? { "x-api-key": apiKey } : { "user-agent": "ResaleMasterLab/3.1 (public marketplace research)" }) } });
            if (![301, 302, 303, 307, 308].includes(response.status))
                break;
            const location = response.headers.get("location");
            if (!location || redirects >= 2 || apiKey)
                throw new UpstreamError("Unusable upstream redirect", response.status);
            const next = new URL(location, current);
            if (next.protocol !== "https:" || next.username || next.password || next.port || next.hostname.replace(/^www\./, "") !== current.hostname.replace(/^www\./, ""))
                throw new UpstreamError("Cross-site redirect rejected", response.status);
            await response.body?.cancel().catch(() => { });
            current = next;
        }
        if (!response.ok)
            throw new UpstreamError(`Upstream HTTP ${response.status}`, response.status);
        const text = await limitedText(response);
        if (!apiKey && /verify you are human|checking your browser|cf-chl-|access denied|captcha challenge/i.test(text.slice(0, 50000)))
            throw new UpstreamError("Marketplace returned an access challenge", 403);
        return { text, status: response.status, contentType: response.headers.get("content-type") || "", finalUrl: current.toString() };
    }
    finally {
        clearTimeout(timer);
        signal.removeEventListener("abort", abort);
    }
}
// Render only the same fixed, public Mercari search URL. Never retry an explicit
// access denial, supply marketplace credentials, solve challenges, or change identity.
async function renderMercari(url, signal, renderer) {
    const target = new URL(url);
    if (target.origin !== "https://jp.mercari.com" || target.pathname !== "/en/search") throw new Error("Invalid render target");
    const controller = new AbortController();
    const abort = () => controller.abort();
    if (signal.aborted) abort(); else signal.addEventListener("abort", abort, {once:true});
    const timer = setTimeout(abort, 32_000);
    try {
        const response = await fetch(`https://api.cloudflare.com/client/v4/accounts/${renderer.account}/browser-rendering/content`, {
            method:"POST", redirect:"error", cache:"no-store", signal:controller.signal,
            headers:{authorization:`Bearer ${renderer.token}`, "content-type":"application/json", accept:"application/json"},
            body:JSON.stringify({url, gotoOptions:{waitUntil:"domcontentloaded",timeout:12000}, waitForSelector:{selector:'a[href*="/item/m"], a[href*="/shops/product/"]',timeout:12000}, actionTimeout:15000})
        });
        if (!response.ok) throw new UpstreamError(`Browser Run HTTP ${response.status}`,response.status);
        const result = JSON.parse(await limitedText(response, 12_000_000));
        if (result.success !== true || typeof result.result !== "string") throw new Error("Browser Run did not return rendered HTML");
        if (result.meta?.status && result.meta.status >= 400) throw new UpstreamError("Rendered origin returned HTTP error",result.meta.status);
        if (result.meta?.finalUrl) {
            const final = new URL(result.meta.finalUrl);
            if (final.origin !== target.origin || !/^\/en\/search\/?$/.test(final.pathname) || final.searchParams.get("keyword") !== target.searchParams.get("keyword") || final.searchParams.get("page_token") !== target.searchParams.get("page_token")) throw new Error("Rendered page changed search or pagination target");
        }
        const text = result.result;
        if (text.length > MAX_SOURCE) throw new Error("Rendered HTML exceeded size limit");
        if (/verify you are human|checking your browser|cf-chl-|access denied|captcha challenge/i.test(text.slice(0,50000))) throw new UpstreamError("Rendered page returned an access challenge",403);
        return {text,status:response.status};
    } finally {clearTimeout(timer);signal.removeEventListener("abort",abort);}
}
function mercariSourceStats(text) {
    return { htmlBytes:new TextEncoder().encode(text).length, itemAnchorCount:[...text.matchAll(/<a\b[^>]*\bhref\s*=\s*["'][^"']*\/(?:item\/m\d+|items\/[a-f0-9-]{36}|shops\/product\/)/gi)].length,
        imageTags:[...text.matchAll(/<img\b/gi)].length, scriptTags:[...text.matchAll(/<script\b/gi)].length, flightPushes:[...text.matchAll(/self\.__next_f\.push\(/g)].length, itemIdMentions:[...text.matchAll(/\bm\d{8,15}\b/g)].length };
}
function internalRequest(path, body, signal) { return new Request(`https://resalemasterlab.internal${path}`, { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify(body), signal }); }
function asObject(value) { return value && typeof value === "object" && !Array.isArray(value) ? value : {}; }
function explicitNext(html) {
    // A rel=next link is positive evidence, but its absence is NOT proof of exhaustion.
    if (/<link\b[^>]*\brel=["']next["']/i.test(html) || /<a\b[^>]*\brel=["']next["']/i.test(html))
        return true;
    return undefined;
}
// The international storefront has separate product UUIDs, USD prices and opaque
// pageToken values. Read only public result tiles and public continuation links.
function parseMercariGlobal(html, base) {
    const attr = (tag,name) => tag.match(new RegExp(`(?:^|\\s)${name}\\s*=\\s*(?:"([^"]*)"|'([^']*)')`,"i"))?.slice(1).find(v=>v!==undefined)||"";
    const decode = text => String(text||"").replace(/&(?:amp|quot|apos|nbsp|lt|gt);|&#(?:x[\da-f]+|\d+);/gi,m=>{
        const map={"&amp;":"&","&quot;":'"',"&apos;":"'","&nbsp;":" ","&lt;":"<","&gt;":">"};
        if(map[m.toLowerCase()])return map[m.toLowerCase()];const n=/^&#x/i.test(m)?parseInt(m.slice(3,-1),16):parseInt(m.slice(2,-1),10);return Number.isInteger(n)&&n>=0&&n<=0x10ffff?String.fromCodePoint(n):"";
    });
    const clean=text=>decode(String(text||"").replace(/<[^>]*>/g," ")).replace(/\s+/g," ").trim();
    const markup=html.replace(/<script\b[^>]*>[\s\S]*?<\/script\s*>|<style\b[^>]*>[\s\S]*?<\/style\s*>/gi,"");
    const current=new URL(base), cards=new Map();let tiles=0,sold=0,nextToken=null;
    for(const m of markup.matchAll(/<a\b([^>]*)>([\s\S]*?)<\/a\s*>/gi)) {
        const href=decode(attr(m[1],"href"));let u;try{u=new URL(href,current)}catch{continue}
        if(u.origin!==current.origin||u.username||u.password)continue;
        if(u.pathname==="/en/search"&&u.searchParams.get("keyword")===current.searchParams.get("keyword")&&u.searchParams.get("sort")===current.searchParams.get("sort")&&/^(?:Load more|Next(?: page)?)$/i.test(clean(m[2]))){
            const t=u.searchParams.get("pageToken");if(t&&/^[A-Za-z0-9+/_=-]{1,1800}$/.test(t)&&t!==current.searchParams.get("pageToken"))nextToken=t;
        }
        const id=u.pathname.match(/^\/en\/items\/([a-f0-9]{8}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{12})$/i)?.[1];
        if(!id||attr(m[1],"data-testid")!==`serp-item-tile-${id}`)continue;
        tiles++;const text=clean(m[2]);
        if(/\bsold\s*out\b|\bsold\s*$/i.test(text)){sold++;continue;}
        const price=text.match(/\$\s*([\d,]+(?:\.\d{1,2})?)/);if(!price)continue;
        const amount=Number(price[1].replace(/,/g,""));if(!Number.isFinite(amount)||amount<=0)continue;
        const title=text.slice(0,price.index).trim();if(title.length<2||title.length>500)continue;
        const img=[...m[2].matchAll(/<img\b([^>]*)>/gi)].map(x=>decode(attr(x[1],"src")||attr(x[1],"data-src"))).find(x=>{try{const v=new URL(x);return v.protocol==="https:"&&!v.username&&!v.password&&!v.port&&["static.mercdn.net","assets.mercari-shops-static.com"].includes(v.hostname);}catch{return false;}});
        if(!img)continue;
        const url=`${current.origin}/en/items/${id}`;
        if(!cards.has(url))cards.set(url,{id:`Mercari Japan-${url}`,marketplace:"Mercari Japan",title,brand:"Unspecified",price:amount,shipping:0,condition:"Check listing",size:"Unknown",articleType:__load("_shared/resale-marketplace-v32/lib/apparel.js").inferApparelType(title,""),image:img,url,description:"Mercari international storefront displayed USD price; shipping and import costs not included.",live:true});
    }
    const end=tiles===0&&/\b(?:No items found|No matching items found|No results found)\b/i.test(clean(markup));
    return {cards:[...cards.values()].slice(0,120),tiles,sold,nextToken,end};
}
// Dedicated Ichiba search parser. Only exact item URLs and product-local evidence.
function rakutenItemUrl(value, base) {
    try {
        const u=new URL(String(value||'').replaceAll('&amp;','&'),base);
        if(u.origin!=='https://item.rakuten.co.jp'||u.username||u.password||!/^\/[a-z0-9_-]+\/[a-z0-9_.-]+\/?$/i.test(u.pathname))return '';
        const [shop,item]=u.pathname.split('/').filter(Boolean);
        if(/^(?:category|shop|search|ranking|review|info|about|guide|company|cart|index|contact|top|sale|event|coupon)(?:[._-]|$)/i.test(item)||/\.html?$/i.test(item)||/^c\d{8,}$/i.test(item))return '';
        return `https://item.rakuten.co.jp/${shop}/${item}/`;
    }catch{return '';}
}
function rakutenPhoto(value, base) {
    try{const u=new URL(String(value||'').replaceAll('&amp;','&'),base);if(u.protocol!=='https:'||u.username||u.password||u.port||!['image.rakuten.co.jp','thumbnail.image.rakuten.co.jp','tshop.r10s.jp'].includes(u.hostname)||/logo|placeholder|no[-_]?image|banner|icon|sprite|badge|tracking|pixel|coupon|ranking/i.test(u.pathname)||!/(?:\.(?:jpe?g|png|webp|gif|avif)$|\/cabinet\/)/i.test(u.pathname))return '';return u.href;}catch{return '';}
}
function rakutenCard(title,url,image,amount,availability='') {
    title=String(title||'').trim();amount=Number(amount);
    if(!url||!image||title.length<3||title.length>1000||!Number.isFinite(amount)||amount<=0||/^(?:楽天市場|楽天|Rakuten|商品一覧|ショップ|ランキング|クーポン|もっと詳しく|送料無料|Shop|View all|See more)(?:\s*[:：]?\s*)$/i.test(title)||/^(?:0|false|sold_out|outofstock|discontinued|https?:\/\/schema.org\/(?:OutOfStock|Discontinued))$/i.test(String(availability)))return null;
    return {id:`Rakuten-${url}`,marketplace:'Rakuten',title,brand:'Unspecified',price:amount/155,shipping:0,condition:'Check listing',size:'Unknown',articleType:__load('_shared/resale-marketplace-v32/lib/apparel.js').inferApparelType(title,''),image,url,description:`Original price ${amount.toLocaleString('en-US')} JPY; displayed USD value is an estimate.`,live:true};
}
function rakutenRecords(payload, base) {
    const rows=[];
    const walk=(v,depth=0)=>{if(!v||typeof v!=='object'||depth>18||rows.length>=500)return;if(Array.isArray(v)){for(const x of v)walk(x,depth+1);return;}
        const type=String(v['@type']||'');const native=typeof v.itemName==='string'&&typeof v.itemCode==='string'&&typeof v.itemUrl==='string';
        if(native||type==='Product'){
            const offer=Array.isArray(v.offers)?v.offers[0]:v.offers||{};
            const url=rakutenItemUrl(native?v.itemUrl:(v.url||offer.url),base);
            const images=native?[...(Array.isArray(v.mediumImageUrls)?v.mediumImageUrls:[]),...(Array.isArray(v.smallImageUrls)?v.smallImageUrls:[])]:Array.isArray(v.image)?v.image:[v.image];
            const image=images.map(x=>rakutenPhoto(typeof x==='string'?x:x?.imageUrl||x?.url||x?.contentUrl,base)).find(Boolean);
            const amount=native?v.itemPrice:offer.price;const currency=native?'JPY':offer.priceCurrency;
            const shop=url&&new URL(url).pathname.split('/')[1];
            if(currency==='JPY'&&(!native||v.itemCode.split(':')[0]===shop)){const card=rakutenCard(native?v.itemName:v.name,url,image,amount,native?v.availability:offer.availability);if(card)rows.push(card);}
            return;
        }
        for(const x of Object.values(v))walk(x,depth+1);
    };walk(payload);return rows;
}
function parseRakutenPage(html,base){
    const attr=(tag,k)=>tag.match(new RegExp(`(?:^|\\s)${k}\\s*=\\s*(?:"([^"]*)"|'([^']*)')`,'i'))?.slice(1).find(v=>v!==undefined)||'';
    const decode=s=>String(s||'').replace(/&(?:amp|quot|apos|nbsp|lt|gt);|&#(?:x[\da-f]+|\d+);/gi,m=>{const a={'&amp;':'&','&quot;':'"','&apos;':"'",'&nbsp;':' ','&lt;':'<','&gt;':'>'};if(a[m.toLowerCase()])return a[m.toLowerCase()];const n=/^&#x/i.test(m)?parseInt(m.slice(3,-1),16):parseInt(m.slice(2,-1),10);return n>=0&&n<=0x10ffff?String.fromCodePoint(n):'';});
    const clean=s=>decode(String(s||'').replace(/<[^>]*>/g,' ')).replace(/\s+/g,' ').trim();
    const cards=new Map();const add=x=>{if(x&&!cards.has(x.url))cards.set(x.url,x);};
    // Read only explicit product schemas / native item records, not arbitrary links or ads.
    try{rakutenRecords(JSON.parse(html),base).forEach(add);}catch{}
    for(const script of html.matchAll(/<script\b([^>]*)>([\s\S]*?)<\/script\s*>/gi)){
        if(script[2].length>3_000_000)continue;
        if(!/json/i.test(attr(script[1],'type'))&&!/(?:__NEXT_DATA__|itemCode|itemListElement)/.test(script[2]))continue;
        try{rakutenRecords(JSON.parse(script[2]),base).forEach(add);}catch{const match=script[2].match(/^\s*(?:window\.)?(?:__INITIAL_STATE__|__NEXT_DATA__|__PRELOADED_STATE__)\s*=\s*([\s\S]+?)\s*;?\s*$/);if(match)try{rakutenRecords(JSON.parse(match[1]),base).forEach(add);}catch{}}
    }
    const structured=cards.size;
    const markup=html.replace(/<script\b[^>]*>[\s\S]*?<\/script\s*>|<style\b[^>]*>[\s\S]*?<\/style\s*>/gi,'');
    const stack=[],ranges=[];let scanned=0;
    for(const m of markup.matchAll(/<\/?(?:div|article|li)\b[^>]*>/gi)){
        if(++scanned>80000)break;
        const tag=m[0].match(/^<\/?(div|article|li)/i)[1].toLowerCase();
        if(!m[0].startsWith('</')){const cls=attr(m[0],'class')+' '+attr(m[0],'data-testid');stack.push({tag,start:m.index,card:/(?:^|\s)(?:searchresultitem|search-result-item|s-item|item-card|product-card|product-tile|search-item)(?:\s|$)/i.test(cls)||tag==='article'});}
        else{let i=stack.length-1;while(i>=0&&stack[i].tag!==tag)i--;if(i<0)continue;const entry=stack[i];stack.length=i;const end=m.index+m[0].length;if(entry.card&&end-entry.start<=100000)ranges.push({start:entry.start,end});}
    }
    let rejected=0;
    for(const r of ranges.sort((a,b)=>(a.end-a.start)-(b.end-b.start))){
        const block=markup.slice(r.start,r.end);const anchors=[...block.matchAll(/<a\b([^>]*)>([\s\S]*?)<\/a\s*>/gi)];
        const links=anchors.map(a=>({a,url:rakutenItemUrl(decode(attr(a[1],'href')),base)})).filter(x=>x.url);
        const unique=new Set(links.map(x=>x.url));if(unique.size!==1){rejected++;continue;}
        const url=links[0].url;if(cards.has(url))continue;
        if(/(?:売り切れ|在庫切れ|販売終了|販売期間前|sold\s*out|out of stock)/i.test(clean(block))){rejected++;continue;}
        // A real item title must be linked to this very item; never use a banner alt or shop label.
        const titles=links.map(({a})=>clean(attr(a[1],'title')||a[2])).filter(x=>x.length>=3&&!/^(?:商品詳細|商品を見る|もっと詳しく|ショップ|送料無料|詳細|view item|shop)$/i.test(x));
        const imgs=links.flatMap(({a})=>[...a[2].matchAll(/<img\b([^>]*)>/gi)]);
        const title=titles.sort((a,b)=>b.length-a.length)[0]||imgs.map(m=>clean(attr(m[1],'alt'))).find(t=>t.length>=3&&!/^(?:photo|image|画像|商品画像|thumbnail)$/i.test(t));
        const srcset=s=>s.split(/,\s*/).map(x=>x.trim().split(/\s+/)).sort((a,b)=>(parseFloat(b[1])||0)-(parseFloat(a[1])||0)).map(x=>x[0]);
        const image=imgs.flatMap(m=>[...srcset(attr(m[1],'data-srcset')),...srcset(attr(m[1],'srcset')),attr(m[1],'data-original'),attr(m[1],'data-lazy-src'),attr(m[1],'data-src'),attr(m[1],'src')]).map(x=>rakutenPhoto(decode(x),base)).find(Boolean);
        // Prefer marked item price, exclude total-with-shipping and points.
        const prices=[...block.matchAll(/<(?:span|div|p)\b([^>]*)>([^<]{1,100})<\/(?:span|div|p)>/gi)].filter(m=>/(?:^|[\s_-])(?:price|price-value|item-price|price--value)(?:$|[\s_-])/i.test(attr(m[1],'class')+' '+attr(m[1],'data-testid'))&&!/shipping|point|original|old|total|送料|ポイント/i.test(attr(m[1],'class')+' '+clean(m[2]))).map(m=>clean(m[2]).match(/^(?:[¥￥]\s*)?([\d,]+)\s*(?:円)?$/)?.[1]).filter(Boolean);
        const raw=clean(block);const fallback=[...raw.matchAll(/([\d,]+)\s*円(?!\s*[（(]?\s*価格\s*\+\s*送料)/g)].filter(m=>!/(?:送料|割引|クーポン)\s*$/.test(raw.slice(Math.max(0,m.index-12),m.index))).map(m=>m[1]);
        const amount=Number(String(prices[0]||fallback[0]||'').replaceAll(',',''));
        const card=rakutenCard(title,url,image,amount);if(card)add(card);else rejected++;
    }
    const current=new URL(base);let observedNext=false;
    const page=Number(current.searchParams.get('p')||1);
    for(const m of markup.matchAll(/<a\b([^>]*)>([\s\S]*?)<\/a\s*>/gi)){try{const u=new URL(decode(attr(m[1],'href')),current);if(u.origin===current.origin&&u.pathname===current.pathname&&Number(u.searchParams.get('p'))===page+1)observedNext=true;}catch{}}
    const text=clean(markup);const totalRaw=text.match(/(?:全\s*)?([\d,]+)\s*件中\s*[\d,]+\s*[-〜～–]\s*[\d,]+\s*件/)||text.match(/([\d,]+)\s*件\s*\(\s*[\d,]+\s*[-〜～–]\s*[\d,]+\s*件\s*\)/);
    const total=totalRaw?Number(totalRaw[1].replaceAll(',','')):undefined;
    const end=cards.size===0&&/(?:検索条件に一致する商品が見つかりません|該当する商品が見つかりません|検索結果が0件|検索結果\s*0\s*件)/.test(text);
    const last=/<(?:button|span)\b[^>]*(?:disabled|aria-disabled=["']true["'])[^>]*>\s*(?:次へ|次のページ|Next)\s*<\//i.test(markup);
    return {cards:[...cards.values()],structured,containers:ranges.length,rejected,observedNext,total,end,last};
}

async function runMarket(marketplace, query, page, cursor, seen, signal, authorizedKey, renderer, setup, rakuten) {
    let sourceUrl = analysis_js_1.MARKETPLACE_INFO[marketplace].search(query);
    const diagnostics = { transport: [], attemptedUrls: [], readableResponses: 0, readerFallbackUsed: false, hydratedListings: 0, upstreamCards: 0, ignoredFilterResponses: 0, httpStatuses: [] };
    const finish = (cards, message, opts) => {
        const valid = (0, market_browse_js_1.uniqueBrowseListings)(cards.filter(x => x.marketplace === marketplace && x.url && x.image && x.title && Number(x.price) > 0));
        const listings = valid.filter(x => !seen.has((0, market_browse_js_1.listingIdentity)(x)));
        return { marketplace, sourceUrl, status: opts.status || "live", message, listings, hasMore: opts.more, nextCursor: opts.cursor, retryable: opts.more, totalResults: opts.total, diagnostics, continuation: opts.method, outcome: opts.outcome || (listings.length ? "new" : valid.length ? "duplicate" : "empty"), returnedCount: valid.length, duplicateCount: valid.length - listings.length, upstreamPage: opts.upstreamPage, observedCursor: opts.observedCursor };
    };
    const isFresh = (cards) => cards.some(x => !seen.has((0, market_browse_js_1.listingIdentity)(x)));
    const fail = (error, method, retryCursor = cursor) => {
        if (error instanceof UpstreamError)
            diagnostics.httpStatuses.push(error.status);
        return finish([], `${marketplace}: ${error instanceof Error ? error.message : "source unavailable"}. Retry the same continuation.`, { more: true, cursor: retryCursor, method, status: "unavailable", outcome: error instanceof UpstreamError && [401, 403, 429].includes(error.status) ? "blocked" : "unavailable" });
    };
    const read = async (url) => { diagnostics.attemptedUrls.push(url); const { text, status } = await publicText(url, signal); diagnostics.readableResponses++; diagnostics.httpStatuses.push(status); return text; };
    const globalMercari = async (position, pageToken, retryCursor) => {
        const method="cursor";
        if(position>MERCARI_MAX_PAGE)return finish([],"Configured Mercari international browse limit reached.",{more:false,method,outcome:"limit"});
        const url=new URL("https://japan.us.mercari.com/en/search");url.searchParams.set("keyword",query);url.searchParams.set("sort","1");if(pageToken)url.searchParams.set("pageToken",pageToken);
        sourceUrl=url.toString();diagnostics.transport.push("mercari-global-public-page");diagnostics.attemptedUrls.push(sourceUrl);
        try {
            const raw=await publicText(sourceUrl,signal);diagnostics.readableResponses++;diagnostics.httpStatuses.push(raw.status);
            const final=new URL(raw.finalUrl);if(final.origin!==url.origin||final.pathname!==url.pathname||final.searchParams.get("keyword")!==query||final.searchParams.get("sort")!=="1"||final.searchParams.get("pageToken")!==url.searchParams.get("pageToken"))throw new Error("Mercari international redirected away from requested search");
            const parsed=parseMercariGlobal(raw.text,sourceUrl);const cards=parsed.cards;diagnostics.upstreamCards=cards.length;
            diagnostics.mercariGlobal={...mercariSourceStats(raw.text),tiles:parsed.tiles,soldExcluded:parsed.sold,validatedCards:cards.length,observedNext:Boolean(parsed.nextToken),explicitEnd:parsed.end};
            if(!cards.length&&!parsed.end&&!(parsed.sold>0&&parsed.nextToken))return fail(new Error("Mercari international storefront also returned no validated products; rendered page or authorized feed required"),method,retryCursor);
            if(parsed.end)return finish(cards,"Mercari international storefront: explicit no results.",{more:false,method,outcome:"exhausted"});
            const more=position<MERCARI_MAX_PAGE;
            const freshCount=cards.filter(x=>!seen.has((0, market_browse_js_1.listingIdentity)(x))).length;
            const next=parsed.nextToken?`global:${position+1}:${parsed.nextToken}`:retryCursor;
            return finish(cards,`Mercari international storefront: ${freshCount} new products loaded (${cards.length} validated USD cards). ${parsed.nextToken?"Public Load more token found.":"No verified next link; retry retained."}`,{more,cursor:more?next:undefined,method,upstreamPage:position,observedCursor:Boolean(parsed.nextToken)});
        }catch(error){return fail(error,method,retryCursor);}
    };
    if (marketplace === "Mercari Japan") {
        if(cursor?.startsWith("global:")){const [,n,t]=cursor.match(/^global:(\d+):([A-Za-z0-9+/_=-]{1,1800})$/)||[];return globalMercari(Number(n),t,cursor);}
        const actual = cursor?.startsWith("page:") ? Number(cursor.slice(5)) : page;
        const method = "numbered"; // Preserve the V32 response contract; upstream uses page_token.
        if (!Number.isInteger(actual) || actual < 1 || actual > MERCARI_MAX_PAGE)
            return finish([], "Configured Mercari browse limit reached; not a claim of catalog exhaustion.", {more:false, method, outcome:"limit"});
        // Mercari English search uses page_token, not page or offset. Keep sort fixed.
        const token = actual > 1 ? `v1:${actual - 1}` : null;
        sourceUrl = `https://jp.mercari.com/en/search?keyword=${encodeURIComponent(query)}&order=desc${token ? `&page_token=${encodeURIComponent(token)}` : ""}&sort=created_time`;
        diagnostics.transport.push("mercari-direct-public-page");
        diagnostics.paginationToken = token;
        try {
            diagnostics.attemptedUrls.push(sourceUrl);
            const raw = await publicText(sourceUrl, signal);
            diagnostics.readableResponses++; diagnostics.httpStatuses.push(raw.status);
            diagnostics.mercariRaw = {...mercariSourceStats(raw.text), contentType:raw.contentType, finalUrl:raw.finalUrl};
            const final = new URL(raw.finalUrl);
            const target = new URL(sourceUrl);
            if (final.pathname !== target.pathname || final.searchParams.get("keyword") !== target.searchParams.get("keyword") || final.searchParams.get("page_token") !== target.searchParams.get("page_token")) throw new Error("Mercari redirected away from the requested search page");
            let parsed = (0, frontend_marketplaces_js_1.parseMercariDirectSource)(raw.text, sourceUrl);
            diagnostics.render = { configured:Boolean(renderer), attempted:false, missing:setup?.missing || [] };
            if (!parsed.cards.length && !parsed.end && !parsed.soldExcluded && renderer) {
                diagnostics.render.attempted = true;
                diagnostics.transport.push("cloudflare-browser-run");
                let rendered;
                try { rendered = await renderMercari(sourceUrl, signal, renderer); }
                catch (error) {
                    diagnostics.render.error = error instanceof UpstreamError ? `HTTP ${error.status}` : error?.name === "AbortError" ? "timeout or cancelled" : "render failed or invalid response";
                    throw error;
                }
                diagnostics.readableResponses++; diagnostics.render.httpStatus = rendered.status;
                diagnostics.render = {...diagnostics.render,...mercariSourceStats(rendered.text)};
                parsed = (0, frontend_marketplaces_js_1.parseMercariDirectSource)(rendered.text, sourceUrl);
            }
            if (actual === 1 && !renderer && !parsed.cards.length && !parsed.end && !parsed.soldExcluded) {
                diagnostics.mercari = {structuredCards:parsed.structuredCards,htmlCards:parsed.htmlCards,soldExcluded:parsed.soldExcluded};
                return await globalMercari(1,null,`page:${actual}`);
            }
            const cards = parsed.cards;
            diagnostics.upstreamCards = cards.length;
            diagnostics.mercari = { structuredCards:parsed.structuredCards, htmlCards:parsed.htmlCards, soldExcluded:parsed.soldExcluded, nextToken:parsed.nextToken, explicitEnd:parsed.end, continuationEvidence:parsed.nextToken ? "public-next-link" : parsed.end ? "explicit-end" : "candidate-page-token" };
            if (!cards.length && !parsed.end && !(parsed.soldExcluded > 0 && parsed.nextToken))
                return fail(new Error(renderer ? "Mercari returned no validated cards even after server rendering" : `Mercari returned no validated public cards; server rendering disabled. Missing or invalid configuration: ${(setup?.missing || []).join(", ") || "unknown"}`), method, `page:${actual}`);
            if (parsed.end && !parsed.nextToken)
                return finish(cards, `Mercari public page ${actual}: ${cards.length} validated cards; explicit end signal.`, {more:false,method,upstreamPage:actual,outcome:cards.length ? undefined : "exhausted"});
            const nextPage = parsed.nextToken ? Number(parsed.nextToken.split(":")[1])+1 : actual+1;
            const more = nextPage <= MERCARI_MAX_PAGE;
            return finish(cards, `Mercari direct page ${actual}: ${cards.length} validated cards. ${isFresh(cards) ? "New products found." : "Only previously loaded products; continuation retained."} ${more ? (parsed.nextToken ? "Public Next link verified." : "Next token is a candidate; not yet verified.") : "Configured browse limit reached."}`, {more, cursor:more ? `page:${nextPage}` : undefined, method, upstreamPage:actual, observedCursor:Boolean(parsed.nextToken), outcome:!more && !isFresh(cards) ? "limit" : undefined});
        } catch(error) { return fail(error, method, `page:${actual}`); }
    }
    if (marketplace === "Depop") {
        const key = authorizedKey;
        if (cursor?.startsWith("provider:") || (!cursor && page === 1 && key)) {
            if (!key)
                return fail(new Error("Cursor feed is not configured"), "cursor");
            try {
                const endpoint = new URL("https://api.api.sh/depop/v1/search");
                endpoint.searchParams.set("q", query);
                endpoint.searchParams.set("country", "us");
                endpoint.searchParams.set("limit", "24");
                if (cursor)
                    endpoint.searchParams.set("cursor", cursor.slice(9));
                diagnostics.transport.push("authorized-depop-feed");
                diagnostics.attemptedUrls.push("https://api.api.sh/depop/v1/search");
                const { text, status } = await publicText(endpoint.toString(), signal, key);
                diagnostics.readableResponses++;
                diagnostics.httpStatuses.push(status);
                const data = asObject(JSON.parse(text));
                const next = data.next_cursor;
                if (data.success === false || !Array.isArray(data.items) || !(next === null || typeof next === "string" && next.length > 0 && next.length <= 2048))
                    throw new Error("Invalid cursor feed response");
                const cards = data.items.map(asObject).filter(x => x.sold !== true && (!x.status || x.status === "STATUS_ONSALE")).map(x => (0, frontend_marketplaces_js_1.partialFromRecord)({ ...x, title: x.title || String(x.description || "").split(/\r?\n/)[0], size: Array.isArray(x.sizes) ? x.sizes[0] : x.size }, marketplace, sourceUrl)).filter((x) => Boolean(x));
                diagnostics.upstreamCards += data.items.length;
                const nextToken = typeof next === "string" ? `provider:${next}` : undefined;
                if (nextToken && nextToken === cursor)
                    return finish(cards, "Depop feed repeated its cursor. Retry the same position.", { more: true, cursor, method: "cursor", outcome: isFresh(cards) ? "new" : "duplicate", total: typeof data.total === "number" ? data.total : undefined });
                return finish(cards, `Authorized Depop cursor response: ${cards.length} validated cards; ${next === null ? "provider reported last page" : "next cursor available"}.`, { more: next !== null, cursor: nextToken, method: "cursor", outcome: next === null && !isFresh(cards) ? "exhausted" : undefined, total: typeof data.total === "number" ? data.total : undefined });
            }
            catch (error) {
                return fail(error, "cursor");
            }
        }
        diagnostics.transport.push("public-depop-search");
        if (!cursor && page === 1) {
            try {
                const text = await read(sourceUrl);
                const state = (0, marketplace_source_parsers_js_1.parseDepopSearchState)(text);
                const cards = (0, frontend_marketplaces_js_1.parseServerMarketplaceSource)(text, marketplace, sourceUrl);
                diagnostics.upstreamCards += cards.length;
                if (!cards.length && state.hasMore !== false)
                    throw new Error("No validated products in initial search");
                return finish(cards, `Depop public search: ${cards.length} validated products. ${state.hasMore === false ? "Marketplace reports no more results." : "Next action checks separate public discovery searches, not a native cursor page."}`, { more: state.hasMore !== false, cursor: state.hasMore !== false ? "discovery:0" : undefined, method: "discovery", total: state.totalResults, observedCursor: Boolean(state.nextCursor), outcome: state.hasMore === false && !cards.length ? "exhausted" : undefined });
            }
            catch (error) {
                return fail(error, "discovery");
            }
        }
        let index = cursor?.startsWith("discovery:") ? Number(cursor.slice(10)) : 0;
        if (!Number.isInteger(index) || index < 0 || index > DISCOVERY.length)
            return fail(new Error("Invalid discovery continuation"), "discovery");
        for (let attempt = 0; attempt < 3 && index < DISCOVERY.length; attempt++) {
            const filter = DISCOVERY[index];
            const url = new URL(sourceUrl);
            url.searchParams.set("priceMin", String(filter.min));
            url.searchParams.set("priceMax", String(filter.max));
            if (filter.sort)
                url.searchParams.set("sort", filter.sort);
            try {
                const text = await read(url.toString());
                const state = (0, marketplace_source_parsers_js_1.parseDepopSearchState)(text);
                const all = (0, frontend_marketplaces_js_1.parseServerMarketplaceSource)(text, marketplace, url.toString());
                diagnostics.upstreamCards += all.length;
                if (!all.length && state.hasMore !== false)
                    return fail(new Error("Public filtered page contained no validated products and no explicit empty result"), "discovery", `discovery:${index}`);
                // Guard against ignored filters. Keep only correctly priced cards; the
                // whole response is rejected if even one card demonstrates a mismatch.
                const ignored = all.some(x => Number(x.price) < filter.min || Number(x.price) > filter.max);
                if (ignored)
                    diagnostics.ignoredFilterResponses++;
                const cards = ignored ? [] : all;
                index++;
                if (isFresh(cards))
                    return finish(cards, `Depop additional discovery: $${filter.min}–$${filter.max}${filter.sort ? " · newest sort" : ""}. Not a native infinite-scroll page.`, { more: index < DISCOVERY.length, cursor: `discovery:${index}`, method: "discovery", observedCursor: Boolean(state.nextCursor) });
            }
            catch (error) {
                return fail(error, "discovery", `discovery:${index}`);
            }
        }
        return finish([], index < DISCOVERY.length ? `No new listings in the checked public searches (${diagnostics.upstreamCards} validated cards returned; ${diagnostics.ignoredFilterResponses} responses ignored the price filter). Continue with the next discovery ranges.` : "Configured public discovery ranges exhausted. Native Depop continuation remains unavailable without an authorized cursor feed.", { more: index < DISCOVERY.length, cursor: `discovery:${index}`, method: "discovery", outcome: index < DISCOVERY.length ? "duplicate" : "limit" });
    }
    const actual = cursor?.startsWith("page:") ? Number(cursor.slice(5)) : page;
    const maxPage = marketplace === "Rakuten" ? RAKUTEN_MAX_PAGE : MAX_PAGE;
    if (!Number.isInteger(actual) || actual < 1 || actual > maxPage)
        return finish([], "Configured page limit reached (not proof that the marketplace has no more results).", { more: false, method: "numbered", outcome: "limit" });
    const next = actual + 1;
    const moreByLimit = actual < maxPage;
    const advance = (cards, message, more = moreByLimit, total) => finish(cards, message, { more: more && moreByLimit, cursor: more && moreByLimit ? `page:${next}` : undefined, method: "numbered", upstreamPage: actual, total, outcome: !more && !isFresh(cards) ? "exhausted" : !moreByLimit && !isFresh(cards) ? "limit" : undefined });
    try {
        if (marketplace === "Grailed") {
            const config = marketplace_source_parsers_js_1.GRAILED_PUBLIC_CONFIG_FALLBACK;
            diagnostics.transport.push("grailed-public-index");
            diagnostics.attemptedUrls.push((0, frontend_marketplaces_js_1.frontendMarketplaceUrls)(marketplace, query, actual - 1)[0]);
            const response = await (0, route_js_2.POST)(internalRequest("/api/grailed-search", { query, page: actual - 1, mode: "active", appId: config.appId, apiKey: config.apiKey, index: config.activeIndex }, signal));
            const data = asObject(await response.json());
            if (!response.ok || data.partial === true)
                throw new Error("Grailed index unavailable");
            if (data.page !== actual - 1)
                throw new Error("Grailed returned a different page than requested");
            diagnostics.readableResponses++;
            const cards = (0, frontend_marketplaces_js_1.parseServerMarketplaceSource)(JSON.stringify(data.hits || []), marketplace, sourceUrl);
            diagnostics.upstreamCards += cards.length;
            diagnostics.httpStatuses.push(Number(response.headers.get("x-rml-upstream-status")) || response.status);
            // Hydrate at most two incomplete product records via their exact listing URLs.
            if (cards.length < 4 && Array.isArray(data.candidates))
                for (const row of data.candidates.slice(0, 2)) {
                    const candidate = asObject(row);
                    let url;
                    try {
                        url = new URL(String(candidate.url));
                    }
                    catch {
                        continue;
                    }
                    if (url.protocol !== "https:" || !['grailed.com', 'www.grailed.com'].includes(url.hostname) || !/^\/listings\/\d+/.test(url.pathname) || url.username || url.password || url.port)
                        continue;
                    try {
                        const text = await read(url.toString());
                        const add = (0, frontend_marketplaces_js_1.parseServerMarketplaceSource)(text, marketplace, url.toString());
                        cards.push(...add);
                        diagnostics.hydratedListings += add.length;
                    }
                    catch { /* keep valid index records */ }
                }
            const more = typeof data.hasMore === "boolean" ? data.hasMore : moreByLimit;
            return advance(cards, `Grailed index page ${actual}: ${cards.length} validated cards. ${isFresh(cards) ? "New products available." : more ? "No unique cards on this page; next index page retained." : "Index reports its last page."}`, more, typeof data.nbHits === "number" ? data.nbHits : undefined);
        }
        let cards = [];
        if (marketplace === "Rakuten") {
            const direct = `https://search.rakuten.co.jp/search/mall/${encodeURIComponent(query)}/?p=${actual}`;
            sourceUrl=direct;
            const retry=`page:${actual}`;
            if(rakuten){
                diagnostics.transport.push("rakuten-official-item-api");
                const endpoint="https://openapi.rakuten.co.jp/ichibams/api/IchibaItem/Search/20260701";
                diagnostics.attemptedUrls.push(endpoint); // never include credentials in diagnostics
                const api=new URL(endpoint);for(const [k,v] of Object.entries({format:"json",keyword:query,page:String(actual),hits:"30",availability:"1",applicationId:rakuten.appId,accessKey:rakuten.key}))api.searchParams.set(k,v);
                const timer=new AbortController();const abort=()=>timer.abort();const deadline=setTimeout(abort,12000);if(signal.aborted)abort();else signal.addEventListener("abort",abort,{once:true});
                try{
                    const response=await fetch(api.href,{signal:timer.signal,redirect:"error",cache:"no-store",headers:{accept:"application/json"}});
                    if(!response.ok)throw new UpstreamError("Rakuten Item Search API HTTP "+response.status,response.status);
                    const payload=JSON.parse(await limitedText(response));diagnostics.readableResponses++;diagnostics.httpStatuses.push(response.status);
                    const rows=payload.Items||payload.items;const total=Number(payload.count),pageCount=Number(payload.pageCount);
                    if(!Array.isArray(rows)||Number(payload.page)!==actual||!Number.isInteger(pageCount)||pageCount<0||pageCount>100||!Number.isFinite(total)||total<0)throw new Error("Unexpected Rakuten Item Search response");
                    cards=rakutenRecords(rows,direct);diagnostics.upstreamCards=cards.length;diagnostics.rakuten={mode:"official",received:rows.length,validated:cards.length,pageCount,total};
                    if(!cards.length&&total>0&&actual<=pageCount)return fail(new Error("Official API returned no validated item records"),"numbered",retry);
                    return advance(cards,`Rakuten official item search page ${actual}: ${cards.length} validated products.`,actual<pageCount,total);
                }catch(error){return fail(error instanceof UpstreamError?error:new Error("Rakuten Item Search API unavailable or invalid response"),"numbered",retry);}
                finally{clearTimeout(deadline);signal.removeEventListener("abort",abort);}
            }
            diagnostics.transport.push("rakuten-direct-public-page");diagnostics.attemptedUrls.push(direct);
            try{
                const raw=await publicText(direct,signal);diagnostics.readableResponses++;diagnostics.httpStatuses.push(raw.status);
                const final=new URL(raw.finalUrl),target=new URL(direct);
                if(final.origin!==target.origin||decodeURIComponent(final.pathname.replace(/\/$/,'')).replace(/\+/g,' ')!==decodeURIComponent(target.pathname.replace(/\/$/,'')).replace(/\+/g,' ')||Number(final.searchParams.get('p')||1)!==actual)throw new Error("Rakuten redirected away from requested search page");
                const parsed=parseRakutenPage(raw.text,direct);cards=parsed.cards;diagnostics.upstreamCards=cards.length;diagnostics.rakuten={mode:"public",structured:parsed.structured,containers:parsed.containers,rejected:parsed.rejected,validated:cards.length,observedNext:parsed.observedNext,explicitEnd:parsed.end||parsed.last};
                if(!cards.length&&!parsed.end)return fail(new Error("No validated Ichiba products; public page may be incomplete or markup changed"),"numbered",retry);
                if(cards.length>120)return fail(new Error("Unexpected oversized Rakuten result page; no listings silently discarded"),"numbered",retry);
                const more=!(parsed.end||(parsed.last&&!parsed.observedNext));
                return advance(cards,`Rakuten public page ${actual}: ${cards.length} validated products.${parsed.observedNext?" Next page found.":more?" No confirmed end; continuation retained.":" Explicit end signal."}`,more,parsed.total);
            }catch(error){return fail(error,"numbered",retry);}
        }
        if (marketplace === "Rakuten Rakuma") {
            const direct = `https://fril.jp/s?query=${encodeURIComponent(query)}&page=${actual}`;
            diagnostics.transport.push("rakuma-direct-public-page");
            try {
                diagnostics.attemptedUrls.push(direct);
                const raw = await publicText(direct, signal);
                diagnostics.readableResponses++; diagnostics.httpStatuses.push(raw.status);
                const final = new URL(raw.finalUrl);
                if(final.hostname !== "fril.jp" || final.pathname !== "/s" || final.searchParams.get("query") !== query || (actual>1 && final.searchParams.get("page") !== String(actual))) throw new Error("Rakuma redirected away from the requested search");
                const found = (0,frontend_marketplaces_js_1.parseServerMarketplaceSource)(raw.text,marketplace,direct,true).filter(item=>{try{const u=new URL(item.url);return u.origin==="https://item.fril.jp"&&/^\/[a-f0-9]{32}\/?$/i.test(u.pathname);}catch{return false;}});
                cards = found.filter(x=>x.image);
                const missing = found.filter(x=>!x.image);
                const photoInfo = diagnostics.rakumaImages = {source:"direct", candidates:found.length, validated:cards.length, missing:missing.length, detailRequests:0, recovered:0};
                // Only a small number of exact, public product-detail pages. Never
                // guess image IDs or use a neighboring listing's photograph.
                const detailController = new AbortController();
                const cancelDetails = () => detailController.abort();
                const detailTimer = setTimeout(cancelDetails, 8000);
                if(signal.aborted) cancelDetails(); else signal.addEventListener("abort",cancelDetails,{once:true});
                try { for (const item of missing.slice(0, 6)) {
                    if(detailController.signal.aborted) break;
                    const detail = new URL(item.url);
                    if(detail.origin!=="https://item.fril.jp" || !/^\/[a-f0-9]{32}\/?$/i.test(detail.pathname)) continue;
                    try {
                        photoInfo.detailRequests++;
                        const response = await publicText(detail.href,detailController.signal);
                        const finalDetail = new URL(response.finalUrl);
                        if(finalDetail.origin!==detail.origin || finalDetail.pathname.replace(/\/$/,"")!==detail.pathname.replace(/\/$/,"")) continue;
                        const attr=(tag,k)=>tag.match(new RegExp(`(?:^|\\s)${k}\\s*=\\s*(?:"([^"]*)"|'([^']*)')`,"i"))?.slice(1).find(v=>v!==undefined)||"";
                        let image="";
                        for(const meta of response.text.matchAll(/<meta\b([^>]*)>/gi)) {
                            if(!/^(?:og:image(?::secure_url)?|twitter:image)$/i.test(attr(meta[1],"property")||attr(meta[1],"name"))) continue;
                            try {const u=new URL(attr(meta[1],"content").replaceAll("&amp;","&"),detail); if(u.protocol==="https:"&&u.hostname==="img.fril.jp"&&!u.username&&!u.password&&!u.port&&/^\/img\//.test(u.pathname)&&!/placeholder|no[-_]?image|logo/i.test(u.pathname)){image=u.href;break;}}catch{}
                        }
                        if(image){cards.push({...item,image});photoInfo.recovered++;diagnostics.hydratedListings++;}
                    }catch(error){if(error instanceof UpstreamError&&[401,403,429].includes(error.status)){photoInfo.detailBlocked=error.status;break;}}
                } } finally { clearTimeout(detailTimer); signal.removeEventListener("abort",cancelDetails); }
                photoInfo.validated=cards.length;photoInfo.missing=found.length-cards.length;
                diagnostics.upstreamCards += found.length;
                if (cards.length) { sourceUrl = direct; return advance(cards, `Rakuma public page ${actual}: ${cards.length} validated products with image URLs; ${photoInfo.missing} candidates still missing images.`); }
                if(photoInfo.detailBlocked)return fail(new UpstreamError("Rakuma detail access restricted",photoInfo.detailBlocked),"numbered",`page:${actual}`);
            } catch (error) {
                if(error instanceof UpstreamError && [401,403,429].includes(error.status)) return fail(error,"numbered",`page:${actual}`);
            }
        }
        if (ZEN.has(marketplace)) {
            diagnostics.transport.push("zenmarket-catalog");
            const response = await (0, route_js_1.POST)(internalRequest("/api/zenmarket-search", { marketplace, query, page: actual - 1 }, signal));
            const data = asObject(await response.json());
            if (Array.isArray(data.attempts))
                diagnostics.attemptedUrls.push(...data.attempts.map(asObject).map(x => String(x.endpoint || "")).filter(Boolean).slice(0, 8));
            if (response.ok && data.ok === true && data.data != null) {
                diagnostics.readableResponses++;
                cards = (0, frontend_marketplaces_js_1.parseServerMarketplaceSource)(JSON.stringify(data.data), marketplace, typeof data.sourceUrl === "string" ? data.sourceUrl : sourceUrl);
                diagnostics.upstreamCards += cards.length;
                diagnostics.httpStatuses.push(Number(data.upstreamStatus) || response.status);
                if (isFresh(cards))
                    return advance(cards, `${marketplace} catalog page ${actual}: validated new listings.`);
            }
        }
        const urls = (0, frontend_marketplaces_js_1.frontendMarketplaceUrls)(marketplace, query, actual - 1).filter(url => (!ZEN.has(marketplace) || !url.includes("zenmarket.jp")) && marketplace !== "Rakuten Rakuma");
        if (marketplace === "Mercari Japan" && actual === 1)
            urls.push(`https://jp.mercari.com/en/search?keyword=${encodeURIComponent(query)}&order=desc&sort=created_time`);
        // Mercari uses cursor-based native navigation; do not fabricate numbered direct URLs.
        let readable = cards.length > 0;
        let lastError;
        for (const url of urls.slice(0, 2)) {
            try {
                diagnostics.transport.push("public-page");
                const text = await read(url);
                const parsed = (0, frontend_marketplaces_js_1.parseServerMarketplaceSource)(text, marketplace, url);
                readable = readable || parsed.length > 0;
                diagnostics.upstreamCards += parsed.length;
                cards.push(...parsed);
                if (isFresh(cards))
                    return advance(cards, `${marketplace} public page ${actual}: validated new listings.${explicitNext(text) ? " Next link found." : ""}`);
            }
            catch (error) {
                lastError = error;
                if (error instanceof UpstreamError && [401, 403, 429].includes(error.status))
                    break;
            }
        }
        if (readable)
            return advance(cards, `${marketplace} page ${actual} repeated already loaded listings. ${moreByLimit ? "The next upstream page is retained for another request." : "Configured browse limit reached."}`);
        return fail(lastError || new Error("No validated cards or explicit end-of-results signal"), "numbered", `page:${actual}`);
    }
    catch (error) {
        return fail(error, "numbered", `page:${actual}`);
    }
}
async function POST(request, authorizedKey = "", renderer = null, setup = {configured:false, missing:[]}, rakuten = null) {
    const start = Date.now();
    let body;
    try {
        if (Number(request.headers.get("content-length")) > MAX_BODY)
            return reply({ ok: false, error: "Request too large" }, 413);
        const raw = await limitedText(new Response(request.body), MAX_BODY);
        body = asObject(JSON.parse(raw));
    }
    catch {
        return reply({ ok: false, error: "Invalid or oversized JSON request" }, 400);
    }
    const query = typeof body.query === "string" ? body.query.normalize("NFKC").trim() : "";
    const markets = Array.isArray(body.markets) ? body.markets : body.marketplace ? [body.marketplace] : [];
    const page = body.page === undefined ? 1 : Number(body.page);
    const cursors = asObject(body.cursors);
    const seen = asObject(body.seen);
    if (!query || query.length > 160 || !markets.length || markets.length > analysis_js_1.MARKETPLACES.length || markets.some(x => !analysis_js_1.MARKETPLACES.includes(x)) || !Number.isInteger(page) || page < 1 || page > (markets.includes("Rakuten") ? RAKUTEN_MAX_PAGE + 1 : markets.includes("Mercari Japan") ? MERCARI_MAX_PAGE + 1 : MAX_PAGE + 1))
        return reply({ ok: false, error: "Invalid query, markets or page" }, 400);
    const selected = [...new Set(markets)];
    for (const market of selected) {
        const c = cursors[market];
        const ids = seen[market];
        if (c !== undefined && (typeof c !== "string" || c.length > 2060 || !(market === "Depop" ? /^(provider:.+|discovery:\d+)$/ : market === "Mercari Japan" ? /^(?:page:\d+|global:[1-9]\d{0,2}:[A-Za-z0-9+/_=-]{1,1800})$/ : /^page:\d+$/).test(c)))
            return reply({ ok: false, error: `Invalid cursor for ${market}` }, 400);
        if (ids !== undefined && (!Array.isArray(ids) || ids.length > 1200 || ids.some(x => typeof x !== "string" || x.length > 1500)))
            return reply({ ok: false, error: `Invalid seen identities for ${market}` }, 400);
    }
    const sources = [];
    // No unbounded fan-out. Each adapter has its own request and source limits.
    for (let i = 0; i < selected.length; i += 2) {
        const batch = await Promise.all(selected.slice(i, i + 2).map(market => runMarket(market, query, page, cursors[market], new Set((seen[market] || [])), request.signal, authorizedKey, renderer, setup, rakuten)));
        sources.push(...batch);
    }
    const results = (0, market_browse_js_1.uniqueBrowseListings)(sources.flatMap(s => s.listings));
    const hasMore = sources.some(s => s.hasMore);
    const unavailable = sources.filter(s => s.status !== "live").length;
    return reply({ ok: unavailable !== sources.length, version: VERSION, service: "scrapewebsite-marketplace-proxy", requestId: crypto.randomUUID(), query, page, state: unavailable === sources.length ? "unavailable" : unavailable ? "partial" : "ok", count: results.length, results, sources, hasMore, cursors: Object.fromEntries(sources.filter(s => s.nextCursor).map(s => [s.marketplace, s.nextCursor])), elapsedMs: Date.now() - start }, unavailable === sources.length ? 503 : 200);
}

},
"_shared/resale-marketplace-v32/lib/analysis.js": (exports, __load) => {
"use strict";
Object.defineProperty(exports, "__esModule", { value: true });
exports.MARKETPLACE_INFO = exports.INTERNATIONAL_MARKETPLACES = exports.RESALE_MARKETPLACES = exports.MARKETPLACES = void 0;
exports.money = money;
exports.median = median;
exports.feeForSale = feeForSale;
exports.analyzeListing = analyzeListing;
exports.inferMarketplace = inferMarketplace;
exports.emptyCompMap = emptyCompMap;
// Goofish remains a legacy parser/API type so old saved records can still be
// opened, but it is no longer exposed as a selectable marketplace anywhere in
// the application. AI Search occupies its former sixth international card.
exports.MARKETPLACES = [
    "Depop", "Grailed", "Poshmark", "Mercari Japan", "JDirectItems Auction",
    "Rakuten", "Rakuten Rakuma", "Bunjang",
];
exports.RESALE_MARKETPLACES = ["Depop", "Grailed", "Poshmark"];
function zenMarketQuery(value) {
    return value.trim().split(/\s+/).filter(Boolean).map(encodeURIComponent).join("%2B");
}
exports.INTERNATIONAL_MARKETPLACES = [
    "Mercari Japan", "JDirectItems Auction", "Rakuten",
    "Rakuten Rakuma", "Bunjang",
];
exports.MARKETPLACE_INFO = {
    Depop: {
        color: "#ff3f55",
        tint: "#fff0f2",
        home: "https://www.depop.com/",
        search: (query) => `https://www.depop.com/search/?q=${encodeURIComponent(query)}`,
        feeSummary: "US preset: 3.3% + $0.45 processing; no seller commission",
    },
    Grailed: {
        color: "#16171a",
        tint: "#f1f2f4",
        home: "https://www.grailed.com/",
        search: (query) => `https://www.grailed.com/shop?query=${encodeURIComponent(query)}`,
        feeSummary: "6% below $120 or 9% at $120+; processing estimate is adjustable",
    },
    Poshmark: {
        color: "#7b2d4f",
        tint: "#f8eef3",
        home: "https://poshmark.com/",
        search: (query) => `https://poshmark.com/search?query=${encodeURIComponent(query)}&type=listings&src=ac`,
        feeSummary: "$2.95 below $15; 20% at $15+",
    },
    "Mercari Japan": {
        color: "#ff3158", tint: "#fff0f4", home: "https://jp.mercari.com/en/",
        search: (query) => `https://jp.mercari.com/en/search?keyword=${encodeURIComponent(query)}&order=desc&sort=created_time`,
        feeSummary: "Japan source; landed-cost estimator includes shipping, FX, and customs reserve",
        sourcingOnly: true, origin: "Japan",
    },
    "JDirectItems Auction": {
        color: "#d43b31", tint: "#fff1ef", home: "https://zenmarket.jp/en/",
        search: (query) => `https://zenmarket.jp/en/search.aspx?q=${zenMarketQuery(query)}&p=1&searchMode=custom&stores=28`,
        feeSummary: "ZenMarket source; proxy and international landed costs estimated",
        sourcingOnly: true, proxy: "ZenMarket", origin: "Japan",
    },
    Rakuten: {
        color: "#bf0000", tint: "#fff0f0", home: "https://zenmarket.jp/en/",
        search: (query) => `https://zenmarket.jp/en/search.aspx?q=${zenMarketQuery(query)}&p=1&searchMode=custom&stores=0`,
        feeSummary: "Direct Rakuten Ichiba; international landed costs estimated",
        sourcingOnly: true, proxy: "ZenMarket", origin: "Japan",
    },
    "Rakuten Rakuma": {
        color: "#59b75c", tint: "#effaf0", home: "https://zenmarket.jp/en/",
        search: (query) => `https://zenmarket.jp/en/search.aspx?q=${zenMarketQuery(query)}&p=1&searchMode=custom&stores=25`,
        feeSummary: "Rakuma through ZenMarket; proxy and landed costs estimated",
        sourcingOnly: true, proxy: "ZenMarket", origin: "Japan",
    },
    Bunjang: {
        color: "#ff4f3d", tint: "#fff2f0", home: "https://globalbunjang.com/",
        search: (query) => `https://globalbunjang.com/search?q=${encodeURIComponent(query)}`,
        feeSummary: "South Korea source; international landed costs estimated",
        sourcingOnly: true, origin: "South Korea",
    },
    Goofish: {
        color: "#f5c400", tint: "#fff9df", home: "https://www.superbuy.com/en/page/fleamarket/",
        search: (query) => {
            const params = new URLSearchParams({
                nTag: "Home-search",
                from: "search-input",
                keyword: query,
            });
            return `https://www.superbuy.com/en/page/search/?${params.toString()}`;
        },
        feeSummary: "Goofish/Xianyu listings searched through Superbuy; proxy, shipping, FX, and customs estimated",
        sourcingOnly: true, proxy: "Superbuy", origin: "China",
    },
};
function money(value) {
    if (!Number.isFinite(value))
        return "$0";
    return new Intl.NumberFormat("en-US", {
        style: "currency",
        currency: "USD",
        maximumFractionDigits: value < 20 ? 2 : 0,
    }).format(value);
}
function median(values) {
    const valid = values.filter(Number.isFinite).sort((a, b) => a - b);
    if (!valid.length)
        return 0;
    const middle = Math.floor(valid.length / 2);
    return valid.length % 2
        ? valid[middle]
        : (valid[middle - 1] + valid[middle]) / 2;
}
function feeForSale(marketplace, salePrice) {
    const price = Math.max(0, salePrice);
    if (exports.MARKETPLACE_INFO[marketplace].sourcingOnly) {
        return { marketplaceFee: 0, processingFee: 0, fixedFee: 0, note: "Source-only marketplace; choose Depop, Grailed, or Poshmark as the resale target" };
    }
    if (marketplace === "Depop") {
        return {
            marketplaceFee: 0,
            processingFee: price * 0.033,
            fixedFee: 0.45,
            note: "US seller preset; boosting is not included",
        };
    }
    if (marketplace === "Grailed") {
        const marketplaceFee = price < 120 ? Math.max(1.99, price * 0.06) : price * 0.09;
        return {
            marketplaceFee,
            processingFee: price * 0.0349,
            fixedFee: 0.49,
            note: "Processing is an editable planning estimate because the actual rate can vary",
        };
    }
    return {
        marketplaceFee: price < 15 ? 2.95 : price * 0.2,
        processingFee: 0,
        fixedFee: 0,
        note: "US seller preset; optional shipping discounts are not included",
    };
}
function targetResult(listing, target, reserve, outboundShipping) {
    const prices = (listing.compPrices[target] ?? []).filter((price) => price > 0);
    const expectedSale = prices.length ? median(prices) : 0;
    const fees = expectedSale > 0
        ? feeForSale(target, expectedSale)
        : { marketplaceFee: 0, processingFee: 0, fixedFee: 0, note: "No sold or comparable price evidence is loaded" };
    const platformFees = fees.marketplaceFee + fees.processingFee + fees.fixedFee;
    const landedCost = listing.price + listing.shipping;
    const netProfit = expectedSale -
        platformFees -
        outboundShipping -
        reserve -
        landedCost;
    return {
        target,
        expectedSale,
        fees,
        platformFees,
        landedCost,
        netProfit,
        roi: landedCost > 0 ? (netProfit / landedCost) * 100 : 0,
        margin: expectedSale > 0 ? (netProfit / expectedSale) * 100 : 0,
        compCount: prices.length,
    };
}
function analyzeListing(listing, target = "Auto", reserve = 5, outboundShipping = 8.5) {
    const candidates = target === "Auto"
        ? exports.RESALE_MARKETPLACES.map((marketplace) => targetResult(listing, marketplace, reserve, outboundShipping))
        : [targetResult(listing, target, reserve, outboundShipping)];
    const best = candidates.sort((a, b) => b.netProfit - a.netProfit)[0];
    if (!best.compCount || best.expectedSale <= 0) {
        return {
            targetMarketplace: best.target,
            expectedSale: 0,
            platformFees: 0,
            outboundShipping,
            reserve,
            landedCost: best.landedCost,
            netProfit: -(best.landedCost + outboundShipping + reserve),
            roi: best.landedCost > 0
                ? (-(best.landedCost + outboundShipping + reserve) / best.landedCost) * 100
                : 0,
            margin: 0,
            score: 0,
            confidence: 0,
            compCount: 0,
            verdict: "Pass",
            fees: best.fees,
        };
    }
    const evidenceScore = Math.min(100, best.compCount * 18);
    const sellerScore = Math.min(100, listing.sellerRating * 14 + Math.log10(listing.sellerSales + 1) * 15);
    const engagementScore = listing.engagement?.popularityScore ??
        (listing.likes > 0 ? Math.min(72, 18 + Math.log1p(listing.likes) * 13) : 0);
    const engagementEvidence = listing.engagement ? listing.engagement.confidence : listing.likes > 0 ? 42 : 0;
    const riskPenalty = listing.riskSignals.length * 7;
    const confidenceBase = listing.engagement
        ? evidenceScore * 0.50 + sellerScore * 0.30 + engagementEvidence * 0.20
        : evidenceScore * 0.58 + sellerScore * 0.42;
    const confidence = Math.round(Math.max(18, Math.min(98, confidenceBase - riskPenalty)));
    const popularityAdjustment = listing.engagement
        ? Math.max(-3, Math.min(9, (engagementScore - 32) * 0.14))
        : listing.likes > 0 ? Math.min(5, Math.log1p(listing.likes) * 0.9) : 0;
    const score = Math.round(Math.max(1, Math.min(99, 45 +
        best.roi * 0.32 +
        best.margin * 0.32 +
        confidence * 0.17 +
        popularityAdjustment -
        listing.riskSignals.length * 5 -
        Math.max(0, listing.ageDays - 14) * 0.25)));
    const verdict = score >= 82 && best.netProfit >= 30
        ? "Strong buy"
        : score >= 64 && best.netProfit > 10
            ? "Worth a look"
            : "Pass";
    return {
        targetMarketplace: best.target,
        expectedSale: best.expectedSale,
        platformFees: best.platformFees,
        outboundShipping,
        reserve,
        landedCost: best.landedCost,
        netProfit: best.netProfit,
        roi: best.roi,
        margin: best.margin,
        score,
        confidence,
        compCount: best.compCount,
        verdict,
        fees: best.fees,
    };
}
function inferMarketplace(url) {
    try {
        const host = new URL(url).hostname.toLowerCase();
        if (host === "depop.com" || host.endsWith(".depop.com"))
            return "Depop";
        if (host === "grailed.com" || host.endsWith(".grailed.com"))
            return "Grailed";
        if (host === "poshmark.com" || host.endsWith(".poshmark.com"))
            return "Poshmark";
        if (host === "jp.mercari.com")
            return "Mercari Japan";
        if (host.endsWith("zenmarket.jp")) {
            const parsed = new URL(url);
            const path = parsed.pathname.toLowerCase();
            const stores = parsed.searchParams.get("stores");
            if (path.includes("mercari") || stores === "27")
                return "Mercari Japan";
            if (path.includes("yahoo") || path.includes("auction") || stores === "28")
                return "JDirectItems Auction";
            if (path.includes("rakuma") || stores === "25")
                return "Rakuten Rakuma";
            return "Rakuten";
        }
        if (host.endsWith("globalbunjang.com"))
            return "Bunjang";
        if (host.endsWith("superbuy.com"))
            return "Goofish";
    }
    catch {
        return null;
    }
    return null;
}
function emptyCompMap() {
    return Object.fromEntries(exports.MARKETPLACES.map((marketplace) => [marketplace, []]));
}

},
"_shared/resale-marketplace-v32/lib/frontend-marketplaces.js": (exports, __load) => {
"use strict";
Object.defineProperty(exports, "__esModule", { value: true });
exports.frontendMarketplaceUrls = frontendMarketplaceUrls;
exports.canonicalListingUrl = canonicalListingUrl;
exports.partialFromRecord = partialFromRecord;
exports.parseServerMarketplaceSource = parseServerMarketplaceSource;
exports.searchMarketplaceFrontend = searchMarketplaceFrontend;
exports.searchAiWebFrontend = searchAiWebFrontend;
exports.searchMarketplaceApi = searchMarketplaceApi;
const analysis_js_1 = __load("_shared/resale-marketplace-v32/lib/analysis.js");
const public_listing_record_js_1 = __load("_shared/resale-marketplace-v32/lib/public-listing-record.js");
const market_browse_js_1 = __load("_shared/resale-marketplace-v32/lib/market-browse.js");
const apparel_js_1 = __load("_shared/resale-marketplace-v32/lib/apparel.js");
const zenmarket_source_parsers_js_1 = __load("_shared/resale-marketplace-v32/lib/zenmarket-source-parsers.js");
const marketplace_source_parsers_js_1 = __load("_shared/resale-marketplace-v32/lib/marketplace-source-parsers.js");
const MAX_RESPONSE_CHARS = 5_500_000;
const DIRECT_TIMEOUT_MS = 12_000;
const DEPOP_FRONTEND_API_TIMEOUT_MS = 30_000;
const READER_TIMEOUT_MS = 20_000;
const MARKETPLACE_PAGE_SIZE = 40;
const MAX_MARKETPLACE_PAGES = 20;
const JINA_KEY_STORAGE = "rml:jina-reader-key";
const MARKETPLACE_RELAY_CONCURRENCY = 3;
let marketplaceRelayActive = 0;
const marketplaceRelayQueue = [];
async function withMarketplaceRelaySlot(work) {
    await new Promise((resolve) => {
        const start = () => {
            marketplaceRelayActive += 1;
            resolve();
        };
        if (marketplaceRelayActive < MARKETPLACE_RELAY_CONCURRENCY)
            start();
        else
            marketplaceRelayQueue.push(start);
    });
    try {
        return await work();
    }
    finally {
        marketplaceRelayActive = Math.max(0, marketplaceRelayActive - 1);
        marketplaceRelayQueue.shift()?.();
    }
}
const CORS_BLOCKED_MARKETPLACE_HOSTS = [
    "depop.com",
    "grailed.com",
    "poshmark.com",
    "jp.mercari.com",
    "zenmarket.jp",
    "rakuten.co.jp",
    "fril.jp",
    "globalbunjang.com",
    "ebay.com",
    "mercari.com",
    "facebook.com",
    "superbuy.com",
    "goofish.com",
    "2.taobao.com",
];
function hostnameMatches(hostname, domain) {
    return hostname === domain || hostname.endsWith(`.${domain}`);
}
function directBrowserFetchAllowed(url) {
    try {
        const hostname = new URL(url).hostname.toLowerCase();
        return !CORS_BLOCKED_MARKETPLACE_HOSTS.some((domain) => hostnameMatches(hostname, domain));
    }
    catch {
        return false;
    }
}
function stringValue(value) {
    return typeof value === "string" ? value.trim() : "";
}
function absoluteUrl(value, base) {
    if (!value)
        return "";
    try {
        return new URL(value.replaceAll("&amp;", "&").replaceAll("\\/", "/"), base).toString();
    }
    catch {
        return "";
    }
}
function safeImage(value, base) {
    const url = absoluteUrl(value, base);
    if (!url)
        return "";
    try {
        const parsed = new URL(url);
        const lower = `${parsed.hostname}${parsed.pathname}`.toLowerCase();
        if (/favicon|\.ico(?:$|\?)|logo|sprite|avatar|qr[-_]?code|placeholder|no[-_]?image|blank\.|transparent\.|loading\.|duckduckgo\.com\/ip3\//.test(lower))
            return "";
        if (!/^https?:$/.test(parsed.protocol))
            return "";
        return parsed.toString();
    }
    catch {
        return "";
    }
}
function numberValue(value) {
    const parsed = Number.parseFloat(String(value ?? "").replace(/[^\d.]/g, ""));
    return Number.isFinite(parsed) && parsed > 0 ? parsed : 0;
}
function toUsd(amount, currency) {
    const normalized = currency.toUpperCase();
    if (!amount)
        return 0;
    if (normalized === "JPY")
        return amount / 155;
    if (normalized === "KRW")
        return amount / 1_390;
    if (normalized === "CNY" || normalized === "RMB")
        return amount / 7.2;
    if (normalized === "EUR")
        return amount * 1.08;
    if (normalized === "GBP")
        return amount * 1.28;
    return amount;
}
function slugify(value) {
    return value.toLowerCase().normalize("NFKD")
        .replace(/[\u0300-\u036f]/g, "")
        .replace(/[^a-z0-9]+/g, "-")
        .replace(/^-+|-+$/g, "")
        .slice(0, 80);
}
function encodeZenMarketQuery(value) {
    return value.trim().split(/\s+/).filter(Boolean).map(encodeURIComponent).join("%2B");
}
function frontendMarketplaceUrls(marketplace, query, page = 0, mode = "active") {
    const q = encodeURIComponent(query);
    const zenQ = encodeZenMarketQuery(query);
    const p = String(page + 1);
    if (marketplace === "Depop") {
        const slug = slugify(query);
        return [
            // Use Depop's real public search pages. Their server-rendered/React page
            // source contains product links, prices, sizes and photo records.
            `https://www.depop.com/search/?q=${q}&page=${p}`,
            ...(slug ? [`https://www.depop.com/brands/${slug}/?page=${p}`] : []),
            ...(slug ? [`https://www.depop.com/theme/${slug}/?page=${p}`] : []),
        ];
    }
    if (marketplace === "Grailed")
        return [mode === "sold"
                ? `https://www.grailed.com/sold?query=${q}&page=${p}`
                : `https://www.grailed.com/shop?query=${q}&page=${p}`];
    if (marketplace === "Poshmark")
        return [`https://poshmark.com/search?query=${q}&type=listings&src=ac&page=${p}`];
    if (marketplace === "Mercari Japan")
        return [
            `https://zenmarket.jp/en/search.aspx?q=${zenQ}&p=${p}&searchMode=custom&stores=27`,
            `https://zenmarket.jp/en/mercari.aspx?q=${q}&p=${p}`,
        ];
    if (marketplace === "JDirectItems Auction")
        return [
            `https://zenmarket.jp/en/search.aspx?q=${zenQ}&p=${p}&searchMode=custom&stores=28`,
            `https://zenmarket.jp/en/yahoo.aspx?q=${q}&p=${p}`,
            `https://auctions.yahoo.co.jp/search/search?p=${q}&b=${page * 50 + 1}&n=50`,
        ];
    if (marketplace === "Rakuten")
        return [
            `https://zenmarket.jp/en/search.aspx?q=${zenQ}&p=${p}&searchMode=custom&stores=0`,
            `https://zenmarket.jp/en/rakuten.aspx?q=${q}&p=${p}`,
            `https://search.rakuten.co.jp/search/mall/${q}/?p=${p}`,
        ];
    if (marketplace === "Rakuten Rakuma")
        return [
            `https://zenmarket.jp/en/search.aspx?q=${zenQ}&p=${p}&searchMode=custom&stores=25`,
            `https://zenmarket.jp/en/rakuma.aspx?q=${q}&p=${p}`,
            `https://fril.jp/s?query=${q}&page=${p}`,
        ];
    if (marketplace === "Bunjang")
        return [`https://globalbunjang.com/search?q=${q}&page=${p}`];
    if (marketplace === "Goofish")
        return [
            `https://www.superbuy.com/en/page/search/?nTag=Home-search&from=search-input&keyword=${q}`,
            `https://www.goofish.com/search?q=${q}`,
        ];
    const fallbackMarketplace = marketplace;
    return [analysis_js_1.MARKETPLACE_INFO[fallbackMarketplace].search(query)];
}
function mergeAbortSignals(primary, timeoutMs) {
    const controller = new AbortController();
    const timer = window.setTimeout(() => controller.abort(), timeoutMs);
    const onAbort = () => controller.abort();
    if (primary?.aborted)
        controller.abort();
    else
        primary?.addEventListener("abort", onAbort, { once: true });
    return {
        signal: controller.signal,
        cleanup() {
            window.clearTimeout(timer);
            primary?.removeEventListener("abort", onAbort);
        },
    };
}
async function frontendApiFetchText(url, signal, depop) {
    return withMarketplaceRelaySlot(async () => {
        let timeoutMs = DIRECT_TIMEOUT_MS + 5_000;
        try {
            const hostname = new URL(url).hostname.toLowerCase();
            if (hostname === "depop.com" || hostname.endsWith(".depop.com")) {
                timeoutMs = DEPOP_FRONTEND_API_TIMEOUT_MS;
            }
        }
        catch { /* URL validation happens in the API route. */ }
        const merged = mergeAbortSignals(signal, timeoutMs);
        try {
            const response = await fetch(`/api/listings?source=${encodeURIComponent(url)}${depop ? `&${new URLSearchParams({ rml_depop: depop.mode, ...(depop.cursor ? { cursor: depop.cursor } : {}) })}` : ""}`, {
                method: "GET",
                credentials: "same-origin",
                cache: "no-store",
                signal: merged.signal,
                headers: { Accept: "text/html,application/xhtml+xml,application/json,text/plain;q=0.9,*/*;q=0.6" },
            });
            const relayError = response.headers.get("x-rml-relay-error") === "1";
            const text = (await response.text()).slice(0, MAX_RESPONSE_CHARS);
            if (!response.ok || relayError) {
                let message = `Marketplace page-source relay HTTP ${response.status}`;
                try {
                    const payload = JSON.parse(text);
                    if (typeof payload.error === "string" && payload.error)
                        message = payload.error;
                }
                catch { /* raw error text */ }
                throw new Error(message);
            }
            const upstreamStatus = Number(response.headers.get("x-rml-upstream-status") || "200") || 0;
            const recoveryTransport = response.headers.get("x-rml-recovery-transport") || "official";
            const emptyRecovery = recoveryTransport === "depop-empty";
            return {
                ok: !emptyRecovery && upstreamStatus >= 200 && upstreamStatus < 400,
                status: upstreamStatus,
                url: response.headers.get("x-rml-final-url") || url,
                contentType: response.headers.get("x-rml-upstream-content-type")
                    || response.headers.get("content-type") || "",
                text,
                transport: recoveryTransport === "depop-reader" ? "reader" : "frontend-api",
                recoveryTransport,
            };
        }
        finally {
            merged.cleanup();
        }
    });
}
async function directFetchText(url, signal) {
    const merged = mergeAbortSignals(signal, DIRECT_TIMEOUT_MS);
    try {
        const response = await fetch(url, {
            method: "GET",
            mode: "cors",
            credentials: "omit",
            redirect: "follow",
            cache: "no-store",
            signal: merged.signal,
            headers: {
                Accept: "application/json,text/html,application/xhtml+xml,text/plain;q=0.9,*/*;q=0.7",
            },
        });
        const text = (await response.text()).slice(0, MAX_RESPONSE_CHARS);
        return {
            ok: response.ok,
            status: response.status,
            url: response.url || url,
            contentType: response.headers.get("content-type") || "",
            text,
            transport: "direct",
        };
    }
    finally {
        merged.cleanup();
    }
}
function grailedIndexHosts(appId) {
    const normalized = appId.toLowerCase();
    return [
        `${normalized}-dsn.algolia.net`,
        `${normalized}.algolia.net`,
        `${normalized}-1.algolianet.com`,
        `${normalized}-2.algolianet.com`,
        `${normalized}-3.algolianet.com`,
    ];
}
function grailedSearchPayload(value) {
    if (!value || typeof value !== "object" || Array.isArray(value))
        return {};
    const root = value;
    const results = Array.isArray(root.results) ? root.results : [];
    return results[0] && typeof results[0] === "object" && !Array.isArray(results[0])
        ? results[0]
        : root;
}
function grailedSearchMeta(text) {
    try {
        const payload = grailedSearchPayload(JSON.parse(text));
        const hits = Array.isArray(payload.hits) ? payload.hits.length : 0;
        const candidates = Array.isArray(payload.candidates) ? payload.candidates.length : 0;
        const page = Math.max(0, Number(payload.page) || 0);
        const nbPages = Math.max(0, Number(payload.nbPages) || 0);
        const pageSize = Math.max(1, Number(payload.pageSize) || MARKETPLACE_PAGE_SIZE);
        // Raw Algolia nbHits can represent a broad historical corpus. Only show the
        // validated floor returned by our API, or the rows actually present in a
        // direct browser fallback.
        const total = payload.totalIsValidatedFloor === true
            ? Math.max(0, Number(payload.nbHits) || 0)
            : page * pageSize + hits;
        const hasMore = typeof payload.hasMore === "boolean" ? payload.hasMore : page + 1 < nbPages;
        return { total, hits, candidates, page, nbPages, pageSize, hasMore, partial: payload.partial === true };
    }
    catch {
        return { total: 0, hits: 0, candidates: 0, page: 0, nbPages: 0, pageSize: MARKETPLACE_PAGE_SIZE, hasMore: false, partial: true };
    }
}
function grailedAlgoliaParams(query, page) {
    const cleaned = query.replace(/["\\]/g, " ").replace(/\s+/g, " ").trim();
    const exactQuery = cleaned.includes(" ") ? `"${cleaned}"` : cleaned;
    return new URLSearchParams({
        query: exactQuery,
        page: String(page),
        hitsPerPage: String(MARKETPLACE_PAGE_SIZE),
        typoTolerance: "min",
        advancedSyntax: "true",
        removeWordsIfNoResults: "none",
        queryType: "prefixLast",
        distinct: "true",
        getRankingInfo: "true",
        attributesToRetrieve: "*",
    }).toString();
}
async function directGrailedAlgoliaFetch(config, query, page, mode, signal) {
    const index = mode === "sold" ? config.soldIndex : config.activeIndex;
    const url = `https://www.grailed.com/${mode === "sold" ? "sold" : "shop"}?query=${encodeURIComponent(query)}&page=${page + 1}`;
    for (const host of grailedIndexHosts(config.appId).slice(0, 3)) {
        try {
            const response = await fetch(`https://${host}/1/indexes/*/queries`, {
                method: "POST",
                mode: "cors",
                credentials: "omit",
                redirect: "follow",
                cache: "no-store",
                signal,
                headers: {
                    Accept: "application/json",
                    "content-type": "application/json",
                    "x-algolia-application-id": config.appId,
                    "x-algolia-api-key": config.apiKey,
                },
                body: JSON.stringify({
                    requests: [{ indexName: index, params: grailedAlgoliaParams(query, page) }],
                }),
            });
            const raw = (await response.text()).slice(0, MAX_RESPONSE_CHARS);
            if (!response.ok)
                continue;
            const parsed = JSON.parse(raw);
            const payload = grailedSearchPayload(parsed);
            return {
                ok: true,
                status: response.status,
                url,
                contentType: response.headers.get("content-type") || "application/json",
                text: JSON.stringify(payload),
                transport: "grailed-algolia",
            };
        }
        catch {
            // Try the next standard Algolia host.
        }
    }
    return null;
}
async function frontendGrailedAlgoliaFetch(config, query, page, mode, signal) {
    const merged = mergeAbortSignals(signal, DIRECT_TIMEOUT_MS + 7_000);
    const url = `https://www.grailed.com/${mode === "sold" ? "sold" : "shop"}?query=${encodeURIComponent(query)}&page=${page + 1}`;
    try {
        let apiResponse = null;
        try {
            const response = await fetch("/api/grailed-search", {
                method: "POST",
                credentials: "same-origin",
                cache: "no-store",
                signal: merged.signal,
                headers: { "content-type": "application/json", Accept: "application/json" },
                body: JSON.stringify({
                    query, page, mode,
                    index: mode === "sold" ? config.soldIndex : config.activeIndex,
                    appId: config.appId,
                    apiKey: config.apiKey,
                }),
            });
            const text = (await response.text()).slice(0, MAX_RESPONSE_CHARS);
            const upstreamStatus = Number(response.headers.get("x-rml-upstream-status") || (response.ok ? "200" : "0")) || 0;
            apiResponse = {
                ok: response.ok && upstreamStatus >= 200 && upstreamStatus < 300 && !grailedSearchMeta(text).partial,
                status: upstreamStatus || response.status,
                url,
                contentType: response.headers.get("content-type") || "application/json",
                text: response.ok ? text : JSON.stringify({ hits: [], candidates: [], page, nbHits: 0, partial: true }),
                transport: "grailed-algolia",
            };
            if (apiResponse.ok)
                return apiResponse;
        }
        catch {
            // The browser-side public index request below is the extension-free fallback.
        }
        const direct = await directGrailedAlgoliaFetch(config, query, page, mode, merged.signal);
        if (direct)
            return direct;
        return apiResponse || {
            ok: false,
            status: 0,
            url,
            contentType: "application/json",
            text: JSON.stringify({ hits: [], candidates: [], page, nbHits: 0, partial: true }),
            transport: "grailed-algolia",
        };
    }
    finally {
        merged.cleanup();
    }
}
function jinaApiKey() {
    try {
        return localStorage.getItem(JINA_KEY_STORAGE)?.trim() || "";
    }
    catch {
        return "";
    }
}
async function readerFetchText(url, signal) {
    const key = jinaApiKey();
    if (!key)
        throw new Error("Readable-page fallback is disabled until a Jina API key is configured.");
    const merged = mergeAbortSignals(signal, READER_TIMEOUT_MS);
    const readerUrl = `https://r.jina.ai/${url}`;
    try {
        const response = await fetch(readerUrl, {
            method: "GET",
            mode: "cors",
            credentials: "omit",
            cache: "no-store",
            redirect: "follow",
            signal: merged.signal,
            headers: {
                Accept: "text/plain,application/json;q=0.9,*/*;q=0.5",
                ...(key ? { Authorization: `Bearer ${key}` } : {}),
                "X-Return-Format": "markdown",
            },
        });
        const text = (await response.text()).slice(0, MAX_RESPONSE_CHARS);
        return {
            ok: response.ok,
            status: response.status,
            url,
            contentType: response.headers.get("content-type") || "text/plain",
            text,
            transport: "reader",
        };
    }
    finally {
        merged.cleanup();
    }
}
async function fetchReadableText(url, signal, options = {}) {
    const failures = [];
    // The same-origin frontend API is the primary transport for every supported
    // marketplace, including Depop. The API performs the official-page request
    // and applies its own Depop readable/indexed fallbacks when the origin returns
    // a challenge page, so no browser extension or background tab is required.
    try {
        const relayed = await frontendApiFetchText(url, signal);
        if (relayed.ok && relayed.text.trim())
            return relayed;
        failures.push(`marketplace API upstream HTTP ${relayed.status}`);
    }
    catch (error) {
        failures.push(error instanceof Error ? error.message : "frontend marketplace API unavailable");
    }
    // Only attempt page-origin fetches for hosts known to permit CORS. Depop,
    // Grailed and the other marketplace sites remain API-only in the frontend.
    if (directBrowserFetchAllowed(url)) {
        try {
            const direct = await directFetchText(url, signal);
            if (direct.ok && direct.text.trim())
                return direct;
            failures.push(`direct HTTP ${direct.status}`);
        }
        catch (error) {
            failures.push(error instanceof Error ? error.message : "direct fetch blocked");
        }
    }
    // Preserve the user-configurable Jina reader as a final client-side fallback.
    // Depop normally reaches the same reader through /api/listings first, so this
    // path is only used when the frontend API itself is unavailable.
    if (options.allowReader !== false && jinaApiKey()) {
        try {
            const reader = await readerFetchText(url, signal);
            if (reader.ok && reader.text.trim())
                return reader;
            failures.push(`reader HTTP ${reader.status}`);
        }
        catch (error) {
            failures.push(error instanceof Error ? error.message : "reader unavailable");
        }
    }
    throw new Error(failures.filter(Boolean).join("; ") || "No marketplace-results transport succeeded.");
}
function walkJson(value, visit) {
    const queue = [value];
    const seen = new Set();
    let count = 0;
    while (queue.length && count < 12_000) {
        const current = queue.shift();
        count += 1;
        if (!current || typeof current !== "object")
            continue;
        if (seen.has(current))
            continue;
        seen.add(current);
        if (Array.isArray(current)) {
            queue.push(...current.slice(0, 2_000));
            continue;
        }
        const record = current;
        visit(record);
        queue.push(...Object.values(record).slice(0, 400));
    }
}
function recordValue(record, keys) {
    for (const key of keys) {
        if (record[key] !== undefined && record[key] !== null)
            return record[key];
    }
    const entries = new Map(Object.entries(record).map(([key, value]) => [key.toLowerCase(), value]));
    for (const key of keys) {
        const value = entries.get(key.toLowerCase());
        if (value !== undefined && value !== null)
            return value;
    }
    return undefined;
}
function recordText(record, keys) {
    const value = recordValue(record, keys);
    if (typeof value === "string" && value.trim())
        return value.trim();
    if (typeof value === "number" && Number.isFinite(value))
        return String(value);
    return "";
}
function marketplaceRecordWithUrl(record, marketplace) {
    const enriched = { ...record };
    const assignAlias = (target, keys) => {
        if (enriched[target] !== undefined && enriched[target] !== null && String(enriched[target]).trim())
            return;
        const value = recordValue(record, keys);
        if (value !== undefined && value !== null && String(value).trim())
            enriched[target] = value;
    };
    assignAlias("title", ["ClearTitle", "ItemTitle", "ProductTitle", "TranslatedTitle", "GoodsName", "Name"]);
    assignAlias("itemCode", ["ItemCode", "ProductCode", "AuctionId", "WatchCode"]);
    assignAlias("imageUrl", ["PreviewImageUrl", "ImageUrl", "ImageURL", "ThumbnailUrl", "ItemImage"]);
    assignAlias("description", ["Description", "ItemDescription", "StoreName"]);
    if (marketplace === "Poshmark") {
        assignAlias("image", ["cover_shot", "coverShot", "picture"]);
        assignAlias("price", ["listing_price", "price_amount", "priceAmount"]);
        assignAlias("size", ["size_name", "sizeName"]);
    }
    if (marketplace === "Bunjang") {
        assignAlias("title", ["productName", "name", "product_name"]);
        assignAlias("itemCode", ["pid", "productId", "product_id"]);
        assignAlias("image", ["imageUrl", "productImage", "product_image", "image_url"]);
    }
    assignAlias("storeId", ["StoreId", "StoreID", "ShopId"]);
    assignAlias("storeName", ["StoreName", "Marketplace", "Source"]);
    const priceControl = recordText(record, ["PriceTextControl", "priceTextControl", "PriceHtml", "priceHtml"]);
    if (!recordValue(enriched, ["price", "currentPrice", "priceValue"]) && priceControl) {
        const dataPrices = [
            ["JPY", /data-(?:jpy|yen)=["']([\d,.]+)["']/i],
            ["USD", /data-(?:usd|dollar)=["']([\d,.]+)["']/i],
            ["EUR", /data-eur=["']([\d,.]+)["']/i],
        ];
        for (const [currency, pattern] of dataPrices) {
            const amount = Number.parseFloat(priceControl.match(pattern)?.[1]?.replaceAll(",", "") || "0");
            if (Number.isFinite(amount) && amount > 0) {
                enriched.price = amount;
                enriched.currency = currency;
                break;
            }
        }
        if (!enriched.price) {
            const parsed = (0, public_listing_record_js_1.priceFromPublicText)(priceControl.replace(/<[^>]+>/g, " "));
            if (parsed.amount) {
                enriched.price = parsed.amount;
                enriched.currency = parsed.currency || "JPY";
            }
        }
    }
    if (marketplace === "Grailed") {
        const prettyPath = recordText(enriched, ["pretty_path", "prettyPath"]);
        if (!recordText(enriched, ["url", "web_url", "path"]) && prettyPath)
            enriched.url = prettyPath;
        const cover = enriched.cover_photo && typeof enriched.cover_photo === "object"
            ? enriched.cover_photo
            : enriched.coverPhoto && typeof enriched.coverPhoto === "object"
                ? enriched.coverPhoto : undefined;
        if (!recordText(enriched, ["image", "image_url", "imageUrl"]) && cover) {
            enriched.image = recordText(cover, ["url", "original_url", "originalUrl"]);
        }
        if (!recordText(enriched, ["brand"]) && Array.isArray(enriched.designers)) {
            const designers = enriched.designers.map((value) => value && typeof value === "object"
                ? recordText(value, ["name", "title"]) : String(value || "").trim())
                .filter(Boolean).join(" × ");
            if (designers)
                enriched.brand = designers;
        }
    }
    const existing = recordText(enriched, [
        "url", "web_url", "path", "productUrl", "product_url", "itemUrl", "item_url",
        "detailUrl", "detail_url", "shareUrl", "share_url", "href", "link", "targetUrl",
        "pretty_path", "prettyPath",
    ]);
    if (existing)
        return enriched;
    const id = recordText(enriched, [
        "itemCode", "ItemCode", "item_code", "productCode", "ProductCode", "auctionId", "AuctionId", "auction_id", "productId", "product_id",
        "itemId", "item_id", "objectID", "id",
    ]);
    const storeId = recordText(enriched, ["storeId", "StoreId", "store_id", "shopId", "shop_id"]);
    const storeName = recordText(enriched, ["storeName", "StoreName", "store_name", "store", "source", "marketplace"]);
    if (!id)
        return enriched;
    if (marketplace === "Poshmark" && /^[a-f0-9]{24}$/i.test(id) && recordText(enriched, ["title", "name"])) {
        enriched.url = `https://poshmark.com/listing/${id}`;
    }
    else if (marketplace === "Bunjang" && /^\d+$/.test(id) && recordText(enriched, ["title", "name", "productName"])) {
        enriched.url = `https://globalbunjang.com/product/${id}`;
    }
    else if (marketplace === "Grailed") {
        if (!(0, marketplace_source_parsers_js_1.isGrailedListingRecord)(enriched))
            return enriched;
        const slug = recordText(enriched, ["slug"]);
        enriched.url = `/listings/${id}${slug ? `-${slug.replace(new RegExp(`^${id}-?`), "")}` : ""}`;
    }
    else if (marketplace === "Mercari Japan"
        && (storeId === "27" || /mercari/i.test(storeName) || (!storeId && !storeName))) {
        enriched.url = (0, zenmarket_source_parsers_js_1.zenMarketCanonicalUrl)("Mercari Japan", id);
    }
    else if (marketplace === "Rakuten"
        && (storeId === "0" || /rakuten/i.test(storeName) || (!storeId && !storeName))) {
        enriched.url = (0, zenmarket_source_parsers_js_1.zenMarketCanonicalUrl)("Rakuten", id);
    }
    else if (marketplace === "JDirectItems Auction"
        && (storeId === "28" || /auction|yahoo|jdirect/i.test(storeName) || (!storeId && !storeName))) {
        enriched.url = (0, zenmarket_source_parsers_js_1.zenMarketCanonicalUrl)("JDirectItems Auction", id);
    }
    else if (marketplace === "Rakuten Rakuma"
        && (storeId === "25" || /rakuma|fril/i.test(storeName) || (!storeId && !storeName))) {
        enriched.url = (0, zenmarket_source_parsers_js_1.zenMarketCanonicalUrl)("Rakuten Rakuma", id);
    }
    return enriched;
}
function canonicalListingUrl(value, marketplace, base) {
    const absolute = absoluteUrl(value, base);
    if (!absolute)
        return "";
    try {
        const parsed = new URL(absolute);
        const host = parsed.hostname.toLowerCase();
        const path = parsed.pathname;
        if (parsed.protocol !== "https:")
            return "";
        const hostMatches = (domain) => host === domain || host.endsWith(`.${domain}`);
        if (marketplace === "Depop") {
            const slug = path.match(/^\/products\/([^/]+)\/?$/i)?.[1] || "";
            if (!hostMatches("depop.com") || !slug.includes("-") || !/-[a-z0-9]{4,12}$/i.test(slug))
                return "";
            parsed.search = "";
            parsed.hash = "";
            if (!parsed.pathname.endsWith("/"))
                parsed.pathname += "/";
        }
        else if (marketplace === "Grailed") {
            if (!hostMatches("grailed.com") || !/\/listings\//i.test(path))
                return "";
        }
        else if (marketplace === "Poshmark") {
            if (!hostMatches("poshmark.com") || !/\/listing\//i.test(path))
                return "";
        }
        else if (marketplace === "Mercari Japan") {
            const directMercari = host === "jp.mercari.com" && /^\/(?:en\/)?(?:item\/m\d+|shops\/product\/[a-z0-9_-]+)\/?$/i.test(path);
            const zenMarketMercari = hostMatches("zenmarket.jp")
                && /mercari(?:product)?\.aspx/i.test(path)
                && [...parsed.searchParams.keys()].some((key) => /item|code|id/i.test(key));
            if (!directMercari && !zenMarketMercari)
                return "";
            if (directMercari) {
                parsed.pathname = "/en" + path.replace(/^\/en(?=\/)/, "").replace(/\/$/, "");
                parsed.search = ""; parsed.hash = "";
            }
            else
                parsed.pathname = "/mercariproduct.aspx";
        }
        else if (marketplace === "Rakuten") {
            const valid = (hostMatches("zenmarket.jp") && /rakutenproduct\.aspx/i.test(path))
                || (host === "item.rakuten.co.jp" && path.split("/").filter(Boolean).length >= 2);
            if (!valid)
                return "";
            if (hostMatches("zenmarket.jp"))
                parsed.pathname = "/rakutenproduct.aspx";
        }
        else if (marketplace === "JDirectItems Auction") {
            const valid = (hostMatches("zenmarket.jp") && /(?:auction|yahoo).*\.aspx/i.test(path)
                && [...parsed.searchParams.keys()].some((key) => /item|code|id|auction/i.test(key)))
                || (hostMatches("auctions.yahoo.co.jp") && /\/auction\//i.test(path));
            if (!valid)
                return "";
            if (hostMatches("zenmarket.jp"))
                parsed.pathname = "/auction.aspx";
        }
        else if (marketplace === "Rakuten Rakuma") {
            const valid = (hostMatches("zenmarket.jp") && /rakuma.*\.aspx/i.test(path)
                && [...parsed.searchParams.keys()].some((key) => /item|code|id/i.test(key)))
                || (host === "item.fril.jp" && path.length > 1)
                || (hostMatches("fril.jp") && /\/(?:shop|item)\//i.test(path));
            if (!valid)
                return "";
            if (hostMatches("zenmarket.jp"))
                parsed.pathname = "/rakumaproduct.aspx";
        }
        else if (marketplace === "Bunjang") {
            if (!hostMatches("globalbunjang.com") || !/(?:product|products|item)\//i.test(path))
                return "";
        }
        for (const key of ["utm_source", "utm_medium", "utm_campaign", "utm_content", "scid", "ref", "source"]) {
            parsed.searchParams.delete(key);
        }
        return parsed.toString();
    }
    catch {
        return "";
    }
}
function marketplaceImage(value, marketplace, base) {
    const image = safeImage(value, base);
    if (!image)
        return "";
    try {
        const parsed = new URL(image);
        const host = parsed.hostname.toLowerCase();
        const path = parsed.pathname.toLowerCase();
        if (marketplace === "Depop") {
            if (!(0, marketplace_source_parsers_js_1.isDepopListingImageUrl)(parsed.toString()))
                return "";
        }
        if (marketplace === "Grailed") {
            if (!(0, marketplace_source_parsers_js_1.isGrailedListingImageUrl)(parsed.toString()))
                return "";
        }
        return parsed.toString();
    }
    catch {
        return "";
    }
}
function partialFromRecord(record, marketplace, base) {
    if (marketplace === "Grailed" && !(0, marketplace_source_parsers_js_1.isGrailedListingRecord)(record))
        return null;
    const enriched = marketplaceRecordWithUrl(record, marketplace);
    const normalized = (0, public_listing_record_js_1.normalizePublicListingRecord)(enriched, marketplace, base);
    if (!normalized)
        return null;
    const url = canonicalListingUrl(normalized.rawUrl, marketplace, base);
    if (!url)
        return null;
    const image = marketplaceImage(normalized.image, marketplace, base);
    const price = toUsd(normalized.amount, normalized.currency);
    return {
        id: `${marketplace}-${url}`,
        marketplace,
        title: normalized.title,
        brand: normalized.brand || "Unspecified",
        price,
        shipping: 0,
        condition: normalized.condition || (price > 0 ? "Check listing" : `Price unavailable — open ${marketplace}`),
        size: normalized.size || "Unknown",
        articleType: (0, apparel_js_1.inferApparelType)(normalized.title, `${normalized.category} ${normalized.description}`),
        image,
        url,
        description: [
            normalized.description,
            normalized.amount > 0 && normalized.currency && normalized.currency !== "USD"
                ? `Original price ${normalized.amount.toLocaleString("en-US")} ${normalized.currency}; displayed USD value is an estimate.`
                : "",
        ].filter(Boolean).join(" "),
        live: true,
    };
}
function isCompleteDepopListing(listing) {
    const url = canonicalListingUrl(String(listing.url || ""), "Depop", "https://www.depop.com/");
    const title = String(listing.title || "").trim();
    const image = String(listing.image || "").trim();
    return Boolean(url)
        && title.length >= 3
        && !/^(?:depop|depop listing|marketplace listing|untitled listing)$/i.test(title)
        && Number(listing.price) > 0
        && (0, marketplace_source_parsers_js_1.isDepopListingImageUrl)(image);
}
function isCompleteGrailedListing(listing) {
    const url = canonicalListingUrl(String(listing.url || ""), "Grailed", "https://www.grailed.com/");
    const title = String(listing.title || "").trim();
    const image = String(listing.image || "").trim();
    return Boolean(url)
        && title.length >= 3
        && !/^(?:grailed|marketplace|untitled|listing)(?: listing)?$/i.test(title)
        && Number(listing.price) > 0
        && (0, marketplace_source_parsers_js_1.isGrailedListingImageUrl)(image);
}
function recordsFromJson(value, marketplace, base) {
    const output = [];
    walkJson(value, (record) => {
        const item = partialFromRecord(record, marketplace, base);
        if (item)
            output.push(item);
    });
    return output;
}
function balancedJsonAt(source, start) {
    const opening = source[start];
    const closing = opening === "{" ? "}" : opening === "[" ? "]" : "";
    if (!closing)
        return "";
    let depth = 0;
    let quoted = false;
    let escaped = false;
    for (let index = start; index < source.length && index - start < 1_800_000; index += 1) {
        const char = source[index];
        if (quoted) {
            if (escaped)
                escaped = false;
            else if (char === "\\")
                escaped = true;
            else if (char === '"')
                quoted = false;
            continue;
        }
        if (char === '"') {
            quoted = true;
            continue;
        }
        if (char === opening)
            depth += 1;
        else if (char === closing) {
            depth -= 1;
            if (depth === 0)
                return source.slice(start, index + 1);
        }
    }
    return "";
}
function jsonPayloadsFromScript(content) {
    const payloads = [];
    const tryParse = (candidate) => {
        try {
            payloads.push(JSON.parse(candidate));
        }
        catch { /* not standalone JSON */ }
    };
    tryParse(content.trim());
    for (const match of content.matchAll(/(?:window\.)?(?:__NEXT_DATA__|__INITIAL_STATE__|__APOLLO_STATE__|__PRELOADED_STATE__)\s*=\s*/g)) {
        const from = (match.index || 0) + match[0].length;
        const start = content.slice(from).search(/[\[{]/);
        if (start >= 0) {
            const candidate = balancedJsonAt(content, from + start);
            if (candidate)
                tryParse(candidate);
        }
    }
    const decodedFlight = [];
    for (const match of content.matchAll(/self\.__next_f\.push\(\[\d+,\s*("(?:\\.|[^"\\])*")\s*\]\)/g)) {
        try {
            decodedFlight.push(JSON.parse(match[1]));
        }
        catch { /* malformed flight line */ }
    }
    for (const source of decodedFlight) {
        const normalized = source.replaceAll("\\u002F", "/").replaceAll("\\/", "/");
        for (let index = 0, found = 0; index < normalized.length && found < 80; index += 1) {
            if (normalized[index] !== "{" && normalized[index] !== "[")
                continue;
            const candidate = balancedJsonAt(normalized, index);
            if (!candidate || !/(?:\/products\/|\/listings\/|\/listing\/|item\.rakuten|rakutenproduct|itemCode|productId|itemId|\/item\/m\d+|\/shops\/product\/|"id"\s*:\s*"m\d+"|ITEM_STATUS_)/i.test(candidate))
                continue;
            tryParse(candidate);
            index += candidate.length - 1;
            found += 1;
        }
    }
    return payloads;
}
function parseJsonScripts(document, marketplace, base) {
    const output = [];
    for (const script of document.querySelectorAll("script")) {
        const content = script.textContent?.trim();
        if (!content || content.length > 2_000_000)
            continue;
        const type = script.getAttribute("type") || "";
        if (!/json/i.test(type) && script.id !== "__NEXT_DATA__"
            && !/(?:__next_f|__INITIAL_STATE__|__APOLLO_STATE__|itemListElement|itemCode|mercari|\/products\/|\/listings\/|\/listing\/|item\.rakuten)/i.test(content))
            continue;
        for (const payload of jsonPayloadsFromScript(content)) {
            output.push(...recordsFromJson(payload, marketplace, base));
        }
    }
    return output;
}
function marketplaceHrefPattern(marketplace) {
    if (marketplace === "Depop")
        return /\/products\//i;
    if (marketplace === "Grailed")
        return /\/listings\//i;
    if (marketplace === "Poshmark")
        return /\/listing\//i;
    if (marketplace === "Mercari Japan")
        return /(?:\/item\/|mercari(?:product)?\.aspx)/i;
    if (marketplace === "JDirectItems Auction")
        return /(?:auction|yahoo|product\.aspx|auctionproduct\.aspx)/i;
    if (marketplace === "Rakuten")
        return /(?:rakutenproduct\.aspx|item\.rakuten\.co\.jp)/i;
    if (marketplace === "Rakuten Rakuma")
        return /(?:rakuma|fril\.jp\/shop|fril\.jp\/item)/i;
    if (marketplace === "Bunjang")
        return /(?:product|products|item)\//i;
    return /./;
}
function bestImageFromElement(root, marketplace, base) {
    const candidates = [];
    for (const image of root.querySelectorAll("img")) {
        const srcset = image.getAttribute("srcset") || image.getAttribute("data-srcset") || "";
        candidates.push(...srcset.split(",").map((entry) => entry.trim().split(/\s+/)[0]).filter(Boolean));
        candidates.push(image.getAttribute("src") || "", image.getAttribute("data-src") || "", image.getAttribute("data-original") || "", image.getAttribute("data-lazy-src") || "");
    }
    for (const candidate of candidates.reverse()) {
        const image = marketplaceImage(candidate, marketplace, base);
        if (image)
            return image;
    }
    return "";
}
function bestPublicImageFromElement(root, base) {
    const candidates = [];
    for (const image of root.querySelectorAll("img")) {
        const srcset = image.getAttribute("srcset") || image.getAttribute("data-srcset") || "";
        candidates.push(...srcset.split(",").map((entry) => entry.trim().split(/\s+/)[0]).filter(Boolean));
        candidates.push(image.getAttribute("src") || "", image.getAttribute("data-src") || "", image.getAttribute("data-original") || "", image.getAttribute("data-lazy-src") || "");
    }
    for (const candidate of candidates.reverse()) {
        const image = safeImage(candidate, base);
        if (image)
            return image;
    }
    return "";
}
function textFromSelector(root, selectors) {
    return (root.querySelector(selectors)?.textContent || "").replace(/\s+/g, " ").trim();
}
function listingContainerForAnchor(anchor, marketplace) {
    if (marketplace === "Depop") {
        // Depop nests the link inside a productImageContainer. Selecting the nearest
        // generic [class*=product] ancestor stops before the sibling price/brand
        // fields. The card/list item contains all required product evidence.
        return anchor.closest("li,[class*='productCardRoot'],[data-testid*='product-card'],article") || anchor;
    }
    return anchor.closest("article,li,[data-testid],[data-item-id],[data-product-id],[class*='card'],[class*='item'],[class*='product']") || anchor;
}
function lastUsdPrice(value) {
    const matches = [...value.matchAll(/(?:USD|US\$|\$)\s*([\d,.]+)/gi)]
        .map((match) => Number.parseFloat(match[1].replaceAll(",", "")))
        .filter((amount) => Number.isFinite(amount) && amount > 0);
    return matches.at(-1) || 0;
}
function listingFromAnchor(anchor, marketplace, base) {
    const url = canonicalListingUrl(anchor.getAttribute("href") || "", marketplace, base);
    if (!url || !marketplaceHrefPattern(marketplace).test(url))
        return null;
    const container = listingContainerForAnchor(anchor, marketplace);
    const visibleText = (container.textContent || anchor.textContent || "").replace(/\s+/g, " ").trim();
    const title = (anchor.getAttribute("aria-label") || anchor.getAttribute("title") ||
        textFromSelector(container, "h1,h2,h3,h4,[data-testid*='title'],[class*='title'],[class*='name']") ||
        container.querySelector("img")?.getAttribute("alt") || visibleText).replace(/\s+/g, " ").trim().slice(0, 320);
    if (!title || title.length < 3)
        return null;
    const publicPrice = (0, public_listing_record_js_1.priceFromPublicText)(visibleText);
    const defaultCurrency = ["Rakuten", "Rakuten Rakuma", "JDirectItems Auction", "Mercari Japan"].includes(marketplace)
        ? "JPY" : marketplace === "Bunjang" ? "KRW" : "USD";
    const price = marketplace === "Depop"
        ? lastUsdPrice(visibleText) || toUsd(publicPrice.amount, publicPrice.currency || defaultCurrency)
        : toUsd(publicPrice.amount, publicPrice.currency || defaultCurrency);
    const image = bestImageFromElement(container, marketplace, base);
    const brand = textFromSelector(container, "[class*='brand'],[data-testid*='brand']") || "Unspecified";
    const size = textFromSelector(container, "[class*='size'],[data-testid*='size']") || "Unknown";
    const conditionText = textFromSelector(container, "[class*='condition'],[data-testid*='condition']");
    if (marketplace === "Depop" && (!image || price <= 0 || /^(?:depop|depop listing|listing)$/i.test(title)))
        return null;
    if (marketplace === "Grailed" && (!image || price <= 0 || /^(?:grailed|listing)$/i.test(title)))
        return null;
    return {
        id: `${marketplace}-${url}`,
        marketplace,
        title,
        brand,
        price,
        shipping: 0,
        condition: conditionText || (price > 0 ? "Check listing" : `Price unavailable — open ${marketplace}`),
        size,
        articleType: (0, apparel_js_1.inferApparelType)(title, visibleText),
        image,
        url,
        description: visibleText.slice(0, 900) || "Public listing link discovered in the marketplace page source.",
        live: true,
    };
}
function embeddedListingPathPattern(marketplace) {
    if (marketplace === "Depop")
        return /(?:https?:\/\/[^"'\s<>]+)?\/products\/[a-z0-9_-]+\/?/gi;
    if (marketplace === "Grailed")
        return /(?:https?:\/\/[^"'\s<>]+)?\/listings\/\d+[^"'\s<>]*/gi;
    if (marketplace === "Poshmark")
        return /(?:https?:\/\/[^"'\s<>]+)?\/listing\/[a-z0-9_-]+[^"'\s<>]*/gi;
    if (marketplace === "Mercari Japan")
        return /(?:https?:\/\/(?:jp\.mercari\.com\/(?:en\/)?item\/m\d+|zenmarket\.jp\/[^"\'\s<>]*mercari(?:product)?\.aspx\?[^"\'\s<>]+))/gi;
    if (marketplace === "Rakuten")
        return /https?:\/\/(?:item\.rakuten\.co\.jp\/[^"'\s<>]+|zenmarket\.jp\/[^"'\s<>]*rakutenproduct\.aspx\?[^"'\s<>]+)/gi;
    if (marketplace === "JDirectItems Auction")
        return /https?:\/\/(?:auctions\.yahoo\.co\.jp\/auction\/[^"'\s<>]+|zenmarket\.jp\/[^"'\s<>]*(?:auction|yahoo)[^"'\s<>]*\.aspx\?[^"'\s<>]+)/gi;
    if (marketplace === "Rakuten Rakuma")
        return /https?:\/\/(?:item\.fril\.jp\/[^"'\s<>]+|fril\.jp\/(?:shop|item)\/[^"'\s<>]+|zenmarket\.jp\/[^"'\s<>]*rakuma[^"'\s<>]*\.aspx\?[^"'\s<>]+)/gi;
    if (marketplace === "Bunjang")
        return /(?:https?:\/\/[^"'\s<>]+)?\/(?:product|products|item)\/[a-z0-9_-]+/gi;
    return /$a/gi;
}
function parseEmbeddedSourceLinks(source, marketplace, base) {
    const normalized = source
        .replaceAll("\\u002F", "/")
        .replaceAll("\\/", "/")
        .replaceAll("&amp;", "&")
        .replaceAll('\\"', '"');
    const output = [];
    const pattern = embeddedListingPathPattern(marketplace);
    let count = 0;
    for (const match of normalized.matchAll(pattern)) {
        if (count >= 120)
            break;
        const url = canonicalListingUrl(match[0], marketplace, base);
        if (!url)
            continue;
        const index = match.index || 0;
        const context = normalized.slice(Math.max(0, index - 1_500), Math.min(normalized.length, index + 2_500));
        const title = (context.match(/"(?:display_?title|product_?name|item_?name|itemTitle|productTitle|title|name)"\s*:\s*"([^"\n]{3,320})"/i)?.[1]
            || context.match(/(?:aria-label|title|alt)\s*=\s*"([^"]{3,320})"/i)?.[1]
            || `${marketplace} listing`).replace(/\\u([0-9a-f]{4})/gi, (_, code) => String.fromCharCode(Number.parseInt(code, 16)))
            .replace(/\\n/g, " ").replace(/\s+/g, " ").trim();
        const priceInfo = (0, public_listing_record_js_1.priceFromPublicText)(context);
        const currency = priceInfo.currency || (["Rakuten", "Rakuten Rakuma", "JDirectItems Auction", "Mercari Japan"].includes(marketplace)
            ? "JPY" : marketplace === "Bunjang" ? "KRW" : "USD");
        const imageRaw = context.match(/"(?:imageUrl|image_url|thumbnailUrl|thumbnail_url|cover_image|image|thumbnail|src)"\s*:\s*"(https?:\/\/[^"\s]+)"/i)?.[1]
            || context.match(/<img\b[^>]*(?:src|data-src|data-original)\s*=\s*"([^"]+)"/i)?.[1]
            || "";
        const image = marketplaceImage(imageRaw, marketplace, base);
        if (marketplace === "Depop" && (!image || !priceInfo.amount || /^(?:depop|depop listing|listing)$/i.test(title)))
            continue;
        if (marketplace === "Grailed" && (!image || !priceInfo.amount || /^(?:grailed|grailed listing|listing)$/i.test(title)))
            continue;
        output.push({
            id: `${marketplace}-${url}`,
            marketplace,
            title,
            brand: "Unspecified",
            price: toUsd(priceInfo.amount, currency),
            shipping: 0,
            condition: priceInfo.amount ? "Check listing" : `Price unavailable — open ${marketplace}`,
            size: "Unknown",
            articleType: (0, apparel_js_1.inferApparelType)(title, context),
            image,
            url,
            description: context.replace(/<[^>]+>/g, " ").replace(/\s+/g, " ").trim().slice(0, 900),
            live: true,
        });
        count += 1;
    }
    return output;
}
function parseHtml(text, marketplace, base) {
    const document = new DOMParser().parseFromString(text, "text/html");
    const output = parseJsonScripts(document, marketplace, base);
    for (const anchor of document.querySelectorAll("a[href]")) {
        const listing = listingFromAnchor(anchor, marketplace, base);
        if (listing)
            output.push(listing);
    }
    output.push(...parseEmbeddedSourceLinks(text, marketplace, base));
    if (!output.length) {
        const rawCanonical = document.querySelector('link[rel="canonical"]')?.href
            || document.querySelector('meta[property="og:url"]')?.content || base;
        const canonical = canonicalListingUrl(rawCanonical, marketplace, base);
        const title = document.querySelector('meta[property="og:title"]')?.content
            || document.querySelector('meta[name="twitter:title"]')?.content
            || document.querySelector("h1")?.textContent || document.title;
        const image = marketplaceImage(document.querySelector('meta[property="og:image"]')?.content
            || document.querySelector('meta[name="twitter:image"]')?.content || "", marketplace, canonical || base);
        const priceAmount = document.querySelector('meta[property="product:price:amount"]')?.content || "";
        const priceCurrency = document.querySelector('meta[property="product:price:currency"]')?.content || "";
        const priceText = `${priceCurrency} ${priceAmount} ${document.body.textContent || ""}`;
        const publicPrice = (0, public_listing_record_js_1.priceFromPublicText)(priceText);
        if (title && canonical) {
            output.push({
                id: `${marketplace}-${canonical}`,
                marketplace,
                title: title.replace(/\s+/g, " ").trim(),
                brand: "Unspecified",
                price: toUsd(publicPrice.amount, publicPrice.currency),
                shipping: 0,
                condition: publicPrice.amount ? "Check listing" : `Price unavailable — open ${marketplace}`,
                size: "Unknown",
                articleType: (0, apparel_js_1.inferApparelType)(title, document.body.textContent || ""),
                image,
                url: canonical,
                description: document.querySelector('meta[name="description"]')?.content
                    || document.querySelector('meta[property="og:description"]')?.content || "Public product page.",
                live: true,
            });
        }
    }
    return output;
}
function depopMarkdownListings(text, base) {
    return (0, marketplace_source_parsers_js_1.parseDepopReaderMarkdown)(text)
        .map((record) => partialFromRecord(record, "Depop", base))
        .filter(Boolean);
}
function grailedAlgoliaListings(text, mode, base) {
    try {
        const payload = grailedSearchPayload(JSON.parse(text));
        const rawHits = (Array.isArray(payload.hits) ? payload.hits : [])
            .filter((hit) => Boolean(hit) && typeof hit === "object" && !Array.isArray(hit));
        const strict = rawHits
            .map((hit) => (0, marketplace_source_parsers_js_1.grailedHitToRecord)(hit, mode))
            .filter(Boolean)
            .map((record) => partialFromRecord(record, "Grailed", base))
            .filter((listing) => Boolean(listing) && isCompleteGrailedListing(listing));
        const rawCandidates = rawHits.flatMap((hit) => {
            const id = String(hit.id || hit.objectID || "").trim();
            const title = String(hit.title || hit.display_title || hit.displayTitle || hit.name || "").trim();
            const explicit = String(hit.url || hit.web_url || hit.webUrl || hit.pretty_path || hit.prettyPath || hit.path || "").trim();
            const slug = String(hit.slug || "").replace(new RegExp(`^${id}-?`), "");
            const url = canonicalListingUrl(explicit || (id ? `/listings/${id}${slug ? `-${slug}` : ""}` : ""), "Grailed", base);
            const strongSignals = [
                Number(hit.price || hit.sold_price || hit.soldPrice || 0) > 0,
                Boolean(hit.designers || hit.designer_names || hit.designerNames || hit.brand),
                Boolean(hit.category || hit.category_path || hit.categoryPath || hit.subcategory),
                Boolean(hit.created_at || hit.createdAt || hit.sold_at || hit.soldAt),
                Boolean(hit.pretty_path || hit.prettyPath || hit.slug),
            ].filter(Boolean).length;
            if (!/^\d+$/.test(id) || !url || title.length < 3 || strongSignals < 2)
                return [];
            return [{ id, title, url }];
        });
        const candidates = [
            ...(Array.isArray(payload.candidates) ? payload.candidates : []),
            ...rawCandidates,
        ]
            .filter((value) => Boolean(value) && typeof value === "object" && !Array.isArray(value))
            .flatMap((candidate) => {
            const url = canonicalListingUrl(String(candidate.url || ""), "Grailed", base);
            const title = String(candidate.title || "").trim();
            if (!url || title.length < 3)
                return [];
            return [{
                    id: `Grailed-${url}`,
                    marketplace: "Grailed",
                    title,
                    brand: "Unspecified",
                    price: 0,
                    shipping: 0,
                    condition: "Check listing",
                    size: "Unknown",
                    articleType: (0, apparel_js_1.inferApparelType)(title, ""),
                    image: "",
                    url,
                    description: "Grailed index candidate awaiting official product-page hydration.",
                    live: true,
                }];
        });
        return dedupeListings([...strict, ...candidates], 40);
    }
    catch {
        return [];
    }
}
function parseMarkdown(text, marketplace, base) {
    const output = [];
    if (marketplace === "Depop")
        output.push(...depopMarkdownListings(text, base));
    const linkPattern = /\[([^\]]{3,300})\]\((https?:\/\/[^)\s]+)\)/g;
    const images = [...text.matchAll(/!\[[^\]]*\]\((https?:\/\/[^)\s]+)\)/g)]
        .map((match) => ({ index: match.index || 0, url: marketplaceImage(match[1], marketplace, base) }))
        .filter((entry) => entry.url);
    for (const match of text.matchAll(linkPattern)) {
        const url = canonicalListingUrl(match[2], marketplace, base);
        if (!url || !marketplaceHrefPattern(marketplace).test(url))
            continue;
        const start = Math.max(0, (match.index || 0) - 250);
        const end = Math.min(text.length, (match.index || 0) + match[0].length + 500);
        const context = text.slice(start, end).replace(/\s+/g, " ").trim();
        const publicPrice = (0, public_listing_record_js_1.priceFromPublicText)(context);
        const nearestImage = images
            .map((entry) => ({ ...entry, distance: Math.abs(entry.index - (match.index || 0)) }))
            .sort((a, b) => a.distance - b.distance)[0]?.url || "";
        if (marketplace === "Grailed" && (!nearestImage || !publicPrice.amount))
            continue;
        output.push({
            id: `${marketplace}-${url}`,
            marketplace,
            title: match[1].replace(/\s+/g, " ").trim(),
            brand: "Unspecified",
            price: toUsd(publicPrice.amount, publicPrice.currency),
            shipping: 0,
            condition: publicPrice.amount ? "Check listing" : `Price unavailable — open ${marketplace}`,
            size: "Unknown",
            articleType: (0, apparel_js_1.inferApparelType)(match[1], context),
            image: nearestImage,
            url,
            description: context.slice(0, 900),
            live: true,
        });
    }
    return output;
}
function parseResponse(response, marketplace) {
    const source = response.text.trim();
    if (!source)
        return [];
    const normalizedSource = source.replaceAll("\u002F", "/").replaceAll("\u0026", "&")
        .replaceAll("\/", "/").replaceAll("&amp;", "&");
    const output = [];
    if (marketplace === "Depop") {
        const state = (0, marketplace_source_parsers_js_1.parseDepopSearchState)(source);
        if (state.records.length)
            return state.records.map(record => partialFromRecord(record, "Depop", response.url)).filter(Boolean);
        output.push(...(0, marketplace_source_parsers_js_1.parseDepopSearchPageSource)(source, response.url)
            .map((record) => partialFromRecord(record, "Depop", response.url))
            .filter(Boolean));
        output.push(...depopMarkdownListings(source, response.url));
        const product = (0, marketplace_source_parsers_js_1.parseDepopProductPageSource)(source, response.url);
        if (product) {
            const listing = partialFromRecord(product, "Depop", response.url);
            if (listing) {
                listing.condition = product.condition || listing.condition;
                output.push(listing);
            }
        }
    }
    if (marketplace === "Grailed") {
        const product = (0, marketplace_source_parsers_js_1.parseGrailedProductPageSource)(source, response.url);
        if (product) {
            const listing = partialFromRecord(product, "Grailed", response.url);
            if (listing && isCompleteGrailedListing(listing))
                output.push(listing);
        }
    }
    if (/json/i.test(response.contentType) || /^[\[{]/.test(source)) {
        try {
            let payload = JSON.parse(source);
            if (payload && typeof payload === "object" && !Array.isArray(payload)) {
                const wrapped = recordValue(payload, ["d", "data", "result"]);
                if (typeof wrapped === "string" && /^[\[{]/.test(wrapped.trim())) {
                    try {
                        payload = JSON.parse(wrapped);
                    }
                    catch { /* keep outer JSON */ }
                }
            }
            if (["Mercari Japan", "JDirectItems Auction", "Rakuten", "Rakuten Rakuma"].includes(marketplace)) {
                output.push(...(0, zenmarket_source_parsers_js_1.zenMarketCatalogRecords)(payload, marketplace)
                    .map((record) => partialFromRecord(record, marketplace, response.url)).filter(Boolean));
            }
            output.push(...recordsFromJson(payload, marketplace, response.url));
        }
        catch {
            // Continue with page-source parsing.
        }
    }
    if (["Mercari Japan", "JDirectItems Auction", "Rakuten", "Rakuten Rakuma"].includes(marketplace)) {
        output.push(...(0, zenmarket_source_parsers_js_1.parseZenMarketPageSource)(normalizedSource, marketplace, response.url).map((record) => partialFromRecord(record, marketplace, response.url)).filter(Boolean));
    }
    if (/<(?:!doctype|html|body|script|a)\b/i.test(source)) {
        output.push(...parseHtml(source, marketplace, response.url));
    }
    else {
        output.push(...parseMarkdown(normalizedSource, marketplace, response.url));
    }
    // Always inspect serialized/escaped product paths. React HTML often contains
    // valid listing records even when no matching anchor is server-rendered.
    output.push(...parseEmbeddedSourceLinks(normalizedSource, marketplace, response.url));
    return marketplace === "Grailed" ? output.filter(isCompleteGrailedListing) : output;
}
/** Server-safe parsing: never executes third-party scripts, never associates a
 * price or image with an unrelated nearby product link. */
// Direct Mercari: parse only item-scoped public metadata and anchors; never execute scripts.
function parseMercariDirectSource(source, base) {
    const marketplace = "Mercari Japan";
    const found = new Map(), sold = new Set();
    let structuredCards = 0, htmlCards = 0;
    const attr = (tag, name) => tag.match(new RegExp(`(?:^|\\s)${name}\\s*=\\s*(?:"([^"]*)"|'([^']*)')`, "i"))?.slice(1).find(v => v !== undefined) || "";
    const decode = text => String(text || "").replace(/&(?:amp|quot|apos|nbsp|yen|lt|gt);|&#(?:x[\da-f]+|\d+);/gi, m => {
        const map = {"&amp;":"&","&quot;":"\"","&apos;":"'","&nbsp;":" ","&yen;":"¥","&lt;":"<","&gt;":">"};
        if (map[m.toLowerCase()]) return map[m.toLowerCase()];
        const n = /^&#x/i.test(m) ? parseInt(m.slice(3,-1),16) : parseInt(m.slice(2,-1),10);
        return Number.isInteger(n) && n >= 0 && n <= 0x10ffff ? String.fromCodePoint(n) : "";
    });
    const clean = text => decode(String(text || "").replace(/<[^>]*>/g," ")).replace(/\s+/g," ").trim();
    const canonical = value => {
        const url = canonicalListingUrl(decode(value), marketplace, base);
        return url && new URL(url).hostname === "jp.mercari.com" ? url : "";
    };
    const add = (record, type) => {
        const id = String(record.id || record.itemId || record.item_id || record.productId || record.product_id || "");
        const url = canonical(record.url || record.itemUrl || record.item_url || record.productUrl || record.product_url || record.detailUrl || record.path || record.href || record["@id"] || record.offers?.url || (/^m\d+$/i.test(id) ? `/item/${id}` : ""));
        if (!url) return;
        const status = String(record.status || record.inventory_status || record.itemStatus || record.offers?.availability || "");
        if (record.sold === true || record.isSold === true || /(?:^|[\/_ ])(?:sold(?:_out)?|trading|reserved|outofstock|discontinued|not_for_sale)(?:$|[\/_ ])/i.test(status)) {sold.add(url);found.delete(url);return;}
        if (sold.has(url)) return;
        const item = partialFromRecord({...record,url},marketplace,base);
        if (!item || !item.image || !item.title || !(item.price > 0)) return;
        if (!found.has(url)) { found.set(url,item); if (type === "structured") structuredCards++; else htmlCards++; }
    };
    const payload = value => walkJson(value, record => add(record,"structured"));
    try { payload(JSON.parse(source)); } catch {}
    const flightChunks = [];
    let flightSize = 0;
    for (const m of source.matchAll(/<script\b[^>]*>([\s\S]*?)<\/script\s*>/gi)) {
        if (m[1].length > 5_000_000) continue;
        for (const value of jsonPayloadsFromScript(m[1])) payload(value);
        for (const f of m[1].matchAll(/self\.__next_f\.push\(\[1,\s*("(?:\\.|[^"\\])*")\s*\]\)/g)) {
            try { const chunk = JSON.parse(f[1]); if (flightSize + chunk.length <= 5_000_000) { flightChunks.push(chunk); flightSize += chunk.length; } } catch {}
        }
    }
    // React can split a single serialized JSON record across script tags.
    // Only inspect complete JSON lines; never execute any script.
    if (!found.size && flightChunks.length > 1) {
        const stream = flightChunks.join("");
        for (const line of stream.split("\n")) {
            const row = line.match(/^[0-9a-f]+:(.*)$/i);
            if (!row || !/^[{[]/.test(row[1].trim())) continue;
            try { payload(JSON.parse(row[1])); } catch {}
        }
    }
    const markup = source.replace(/<script\b[^>]*>[\s\S]*?<\/script\s*>|<style\b[^>]*>[\s\S]*?<\/style\s*>/gi, "");
    const current = new URL(base), offset = Number(current.searchParams.get("page_token")?.split(":")[1] || 0);
    let nextToken, disabledNext = false;
    for (const m of markup.matchAll(/<a\b([^>]*)>([\s\S]*?)<\/a\s*>/gi)) {
        const href = decode(attr(m[1],"href"));
        let link; try { link = new URL(href,base); } catch { continue; }
        if (link.origin === current.origin && /^\/(?:en\/)?search\/?$/.test(link.pathname) && link.searchParams.get("keyword") === current.searchParams.get("keyword")) {
            const token = link.searchParams.get("page_token") || "";
            if (/^v1:\d+$/.test(token) && Number(token.slice(3)) === offset+1) nextToken = token;
        }
        const url = canonical(href);
        if (!url) continue;
        const body = m[2];
        const thumbTag = body.match(/<mer-item-thumbnail\b([^>]*)>/i)?.[1] || "";
        const rawText = clean(body), label = clean(attr(m[1],"aria-label"));
        if (/売り切れ|売却済み|\bSOLD\s*OUT\b/i.test(`${rawText} ${label} ${attr(thumbTag,"status")} ${attr(thumbTag,"item-status")}`) || /(?:^|_)sold(?:_out)?$/i.test(attr(thumbTag,"status") || attr(thumbTag,"item-status"))) {sold.add(url);found.delete(url);continue;}
        const images = [...body.matchAll(/<(?:img|source)\b([^>]*)>/gi)];
        const photo = [...images.map(img=>({tag:img[1],image:decode(attr(img[1],"data-src") || attr(img[1],"data-original") || attr(img[1],"data-srcset").trim().split(/\s+/)[0] || attr(img[1],"srcset").trim().split(/\s+/)[0] || attr(img[1],"src"))})), {tag:thumbTag,image:decode(attr(thumbTag,"thumbnail") || attr(thumbTag,"image-url") || attr(thumbTag,"thumbnail-url") || attr(thumbTag,"src"))}].find(img=>/^https:\/\//i.test(img.image) && !/placeholder|no[-_]?image|logo|avatar|sprite/i.test(img.image));
        if (!photo) continue;
        const priceTag = [...body.matchAll(/<[^>]+>/g)].find(tag => /(?:data-testid|itemprop)\s*=\s*["'](?:price|item-price)["']/i.test(tag[0]))?.[0] || "";
        const explicitPrice = decode(attr(thumbTag,"price") || attr(thumbTag,"item-price") || attr(priceTag,"content") || attr(priceTag,"aria-label") || attr(priceTag,"data-price"));
        const amount = (/^(?:[¥￥]|JPY)?\s*[\d,]+$/.test(explicitPrice) ? explicitPrice.replace(/[^\d,]/g,"") : "") || (rawText.match(/(?:[¥￥]|JPY)\s*([\d,]+)/i) || label.match(/(?:[¥￥]|JPY)\s*([\d,]+)/i) || rawText.match(/([\d,]+)\s*(?:円|yen\b|JPY\b)/i) || [])[1];
        if (!amount) continue;
        const title = clean(attr(thumbTag,"item-name") || attr(thumbTag,"itemName") || attr(thumbTag,"name") || attr(photo.tag,"alt") || images.map(img=>attr(img[1],"alt")).find(Boolean) || attr(m[1],"data-item-name") || attr(m[1],"title") || label || rawText).replace(/^(?:\d+%OFF\s*)?(?:現在\s*)?[¥￥]\s*[\d,]+\s*/i, "").replace(/\s*[¥￥]\s*[\d,]+\s*$/, "").replace(/のサムネイル(?:画像)?$/, "").replace(/(?:\s+(?:thumbnail(?: image)?|product image)|^(?:thumbnail(?: image)?|product image)\s+(?:of|for)\s+)/i, "").trim();
        if (title.length < 2) continue;
        add({title,url,image:photo.image,price:Number(amount.replace(/,/g,"")),currency:"JPY"},"html");
    }
    for (const m of markup.matchAll(/<link\b[^>]*>/gi)) {
        if (!/\bnext\b/i.test(attr(m[0],"rel"))) continue;
        try { const u = new URL(decode(attr(m[0],"href")),base);const t=u.searchParams.get("page_token")||"";if(u.origin===current.origin && /^\/(?:en\/)?search\/?$/.test(u.pathname) && u.searchParams.get("keyword")===current.searchParams.get("keyword") && /^v1:\d+$/.test(t) && Number(t.slice(3))===offset+1)nextToken=t; } catch {}
    }
    for (const m of markup.matchAll(/<button\b([^>]*)>([\s\S]*?)<\/button\s*>/gi)) {
        if (/(?:\sdisabled(?:\s|=|$)|aria-disabled\s*=\s*["']true["'])/i.test(m[1]) && /^(?:次へ|Next(?: page)?|Go to next page)$/i.test(clean(attr(m[1],"aria-label") || m[2]))) disabledNext = true;
    }
    const explicitEmpty = /(?:該当する商品がありません|商品が見つかりませんでした|No items found|No matching items found)/i.test(clean(markup));
    return {cards:[...found.values()].slice(0,120),structuredCards,htmlCards,soldExcluded:sold.size,nextToken,end:!nextToken && (disabledNext || (found.size===0 && explicitEmpty))};
}
exports.parseMercariDirectSource = parseMercariDirectSource;

function parseServerMarketplaceSource(source, marketplace, base, allowMissingImage = false) {
    if (!source.trim())
        return [];
    const output = [];
    if (marketplace === "Depop") {
        const state = (0, marketplace_source_parsers_js_1.parseDepopSearchState)(source);
        const records = state.records.length ? state.records : (0, marketplace_source_parsers_js_1.parseDepopSearchPageSource)(source, base);
        return dedupeListings(records.map(record => partialFromRecord(record, marketplace, base)).filter((item) => Boolean(item) && isCompleteDepopListing(item)), 120);
    }
    const zen = ["Mercari Japan", "JDirectItems Auction", "Rakuten", "Rakuten Rakuma"].includes(marketplace);
    const fromPayload = (payload) => {
        if (zen && new URL(base).hostname === "zenmarket.jp")
            output.push(...(0, zenmarket_source_parsers_js_1.zenMarketCatalogRecords)(payload, marketplace).map(record => partialFromRecord(record, marketplace, base)).filter((item) => Boolean(item)));
        else
            walkJson(payload, record => {
                if (record.sold === true || record.isSold === true || /^(sold|sold_out|reserved|not_for_sale|status_sold)$/i.test(String(record.status || record.inventory_status || "")))
                    return;
                const item = partialFromRecord(record, marketplace, base);
                if (item)
                    output.push(item);
            });
    };
    try {
        fromPayload(JSON.parse(source));
    }
    catch { /* HTML */ }
    for (const script of source.matchAll(/<script\b[^>]*>([\s\S]*?)<\/script\s*>/gi)) {
        if (script[1].length > 2_000_000)
            continue;
        if (!/(?:__next_f|__INITIAL_STATE__|__APOLLO_STATE__|itemListElement|itemCode|product|listing|item\.rakuten)/i.test(script[1]))
            continue;
        for (const payload of jsonPayloadsFromScript(script[1]))
            fromPayload(payload);
    }
    if (zen && marketplace !== "Rakuten Rakuma" && new URL(base).hostname === "zenmarket.jp")
        output.push(...(0, zenmarket_source_parsers_js_1.parseZenMarketPageSource)(source, marketplace, base).map(record => partialFromRecord(record, marketplace, base)).filter((item) => Boolean(item)));
    if (marketplace === "Grailed") {
        const record = (0, marketplace_source_parsers_js_1.parseGrailedProductPageSource)(source, base);
        if (record) {
            const item = partialFromRecord(record, marketplace, base);
            if (item)
                output.push(item);
        }
    }
    // Public cards where the image, title and price belong to the same anchor or
    // single-product container. Do not use the legacy nearest-image heuristic.
    const attr = (tag, name) => tag.match(new RegExp(`(?:^|\\s)${name}\\s*=\\s*(?:"([^"]*)"|'([^']*)')`, "i"))?.slice(1).find(v => v !== undefined) || "";
    const clean = (text) => text.replace(/<[^>]*>/g, " ").replace(/&amp;/g, "&").replace(/&quot;/g, '"').replace(/&#(?:39|x27);/gi, "'").replace(/&nbsp;/g, " ").replace(/\s+/g, " ").trim();
    const cardSource = source.replace(/<script\b[^>]*>[\s\S]*?<\/script\s*>/gi, "").replace(/<style\b[^>]*>[\s\S]*?<\/style\s*>/gi, "");
    // Collect explicitly card-like containers, balancing nested divs so sibling
    // prices can be recovered on Poshmark/Bunjang without crossing listing IDs.
    const ranges = [];
    const stack = [];
    let scanned = 0;
    for (const token of cardSource.matchAll(/<\/?(?:div|li|article)\b[^>]*>/gi)) {
        if (++scanned > 60000)
            break;
        const tag = token[0].match(/^<\/?(div|li|article)/i)?.[1].toLowerCase();
        if (!tag)
            continue;
        const start = token.index || 0;
        if (!token[0].startsWith("</")) {
            const candidate = tag !== "div" || /(?:class|data-testid)\s*=\s*["'][^"']*(?:card|tile|listing|product|item)[^"']*["']/i.test(token[0]);
            stack.push({ tag, start, candidate });
        }
        else {
            let at = stack.length - 1;
            while (at >= 0 && stack[at].tag !== tag)
                at--;
            if (at < 0)
                continue;
            const entry = stack[at];
            stack.length = at;
            const end = start + token[0].length;
            if (entry.candidate && end - entry.start <= 20000 && ranges.length < 8000)
                ranges.push({ start: entry.start, end });
        }
    }
    let anchorCount = 0;
    for (const chunk of cardSource.matchAll(/<a\b([^>]*)>([\s\S]*?)<\/a\s*>/gi)) {
        if (++anchorCount > 2500)
            break;
        const url = canonicalListingUrl(attr(chunk[1], "href"), marketplace, base);
        if (!url)
            continue;
        let card = chunk[2];
        // Choose the smallest complete container holding exactly this listing.
        const position = chunk.index || 0;
        for (const range of ranges.filter(r => r.start < position && r.end >= position + chunk[0].length).sort((a, b) => (a.end - a.start) - (b.end - b.start)).slice(0, 8)) {
            const candidate = cardSource.slice(range.start, range.end);
            const ids = new Set([...candidate.matchAll(/<a\b([^>]*)>/gi)].map(a => canonicalListingUrl(attr(a[1], "href"), marketplace, base)).filter(Boolean).map(v => (0, market_browse_js_1.listingIdentity)({ marketplace, url: v })));
            if (ids.size !== 1 || !ids.has((0, market_browse_js_1.listingIdentity)({ marketplace, url })))
                continue;
            if ((allowMissingImage || /<img\b/i.test(candidate)) && (0, public_listing_record_js_1.priceFromPublicText)(clean(candidate)).amount) {
                card = candidate;
                break;
            }
        }
        const imgs = [...card.matchAll(/<img\b([^>]*)>/gi)];
        const srcset = value => value.split(/,\s*/).map(part => { const [url,size] = part.trim().split(/\s+/); return {url, size:parseFloat(size)||0}; }).sort((a,b)=>b.size-a.size).map(x=>x.url);
        const candidates = tag => [attr(tag,"data-original"),attr(tag,"data-lazy-src"),attr(tag,"data-echo"),attr(tag,"data-image-url"),...srcset(attr(tag,"data-srcset")),...srcset(attr(tag,"srcset")),attr(tag,"data-src"),attr(tag,"src")];
        const photo = imgs.map(m => ({ tag:m[1], url:candidates(m[1]).map(v=>marketplaceImage(v,marketplace,base)).find(Boolean) })).find(m => m.url)
            || [...card.matchAll(/<source\b([^>]*)>/gi)].map(m=>({tag:m[1],url:candidates(m[1]).map(v=>marketplaceImage(v,marketplace,base)).find(Boolean)})).find(m=>m.url);
        const named = card.match(/<(?:div|span|p)\b[^>]*class=["'][^"']*(?:item[-_]?(?:name|title)|product[-_]?(?:name|title))[^"']*["'][^>]*>([\s\S]*?)<\/(?:div|span|p)>/i)?.[1];
        const title = clean(attr(chunk[1], "aria-label") || attr(chunk[1], "title") || card.match(/<h[1-4]\b[^>]*>([\s\S]*?)<\/h[1-4]>/i)?.[1] || named || (photo ? attr(photo.tag, "alt") : "") || (marketplace === "Rakuten Rakuma" ? clean(chunk[2]).replace(/[¥￥]\s*[\d,]+.*$/,"").trim() : ""));
        const price = (0, public_listing_record_js_1.priceFromPublicText)(clean(card));
        if (!title || (!photo && !allowMissingImage) || !price.amount || !price.currency)
            continue;
        const item = partialFromRecord({ title, url, image: photo?.url || "", price: price.amount, currency: price.currency, description: title }, marketplace, base);
        if (item)
            output.push(item);
    }
    return dedupeListings(output.filter(item => item.url && (item.image || allowMissingImage) && item.title && Number(item.price) > 0 && (marketplace !== "Grailed" || isCompleteGrailedListing(item))), 120);
}
function dedupeListings(values, limit = 40) {
    const output = new Map();
    for (const listing of values) {
        const key = (0, market_browse_js_1.listingIdentity)(listing);
        if (!key)
            continue;
        const previous = output.get(key);
        if (!previous) {
            output.set(key, listing);
            continue;
        }
        output.set(key, {
            ...previous,
            ...listing,
            title: String(listing.title || previous.title || "Untitled listing"),
            image: marketplaceImage(String(listing.image || previous.image || ""), String(listing.marketplace || previous.marketplace), String(listing.url || previous.url || "")),
            price: Number(listing.price) > 0 ? Number(listing.price) : Number(previous.price) || 0,
            description: String(listing.description || previous.description || ""),
        });
    }
    return [...output.values()].slice(0, limit);
}
function mergeListingDetails(baseListing, detail) {
    const chooseText = (primary, fallback, emptyValues = []) => {
        const first = String(primary || "").trim();
        if (first && !emptyValues.includes(first))
            return first;
        return String(fallback || "").trim();
    };
    return {
        ...baseListing,
        ...detail,
        id: baseListing.id || detail.id,
        marketplace: baseListing.marketplace || detail.marketplace,
        url: baseListing.url || detail.url,
        title: chooseText(detail.title, baseListing.title, ["Marketplace listing", "Untitled listing"]),
        brand: chooseText(detail.brand, baseListing.brand, ["Unspecified"]),
        price: Number(detail.price) > 0 ? Number(detail.price) : Number(baseListing.price) || 0,
        shipping: Number(detail.shipping) > 0 ? Number(detail.shipping) : Number(baseListing.shipping) || 0,
        image: marketplaceImage(String(detail.image || baseListing.image || ""), String(baseListing.marketplace || detail.marketplace), String(baseListing.url || detail.url || "")),
        condition: chooseText(detail.condition, baseListing.condition, ["Check listing", `Price unavailable — open ${baseListing.marketplace}`]),
        size: chooseText(detail.size, baseListing.size, ["Unknown"]),
        description: chooseText(detail.description, baseListing.description, ["Public product page."]),
    };
}
async function hydrateListingPages(listings, marketplace, signal, options = {}) {
    const maxCandidates = Math.max(0, options.maxCandidates ?? 4);
    const maxWorkers = Math.max(1, options.maxWorkers ?? 3);
    const candidates = listings.filter((listing) => listing.url && (!listing.image || Number(listing.price) <= 0 || !listing.description
        || listing.brand === "Unspecified" || listing.size === "Unknown")).slice(0, maxCandidates);
    if (!candidates.length)
        return { listings, hydrated: 0, transports: [] };
    const updates = new Map();
    const transports = new Set();
    let cursor = 0;
    const workers = Array.from({ length: Math.min(maxWorkers, candidates.length) }, async () => {
        while (cursor < candidates.length) {
            const index = cursor;
            cursor += 1;
            const listing = candidates[index];
            const url = String(listing.url || "");
            try {
                const response = await fetchReadableText(url, signal, { allowReader: false });
                transports.add(response.transport);
                const parsed = dedupeListings(parseResponse(response, marketplace), 12);
                const detail = parsed.find((item) => (0, market_browse_js_1.listingIdentity)(item) === (0, market_browse_js_1.listingIdentity)(listing));
                if (detail)
                    updates.set(url, detail);
            }
            catch {
                // Search-page data remains usable when a product page blocks hydration.
            }
        }
    });
    await Promise.allSettled(workers);
    let hydrated = 0;
    const merged = listings.map((listing) => {
        const update = updates.get(String(listing.url || ""));
        if (!update)
            return listing;
        hydrated += 1;
        return mergeListingDetails(listing, update);
    });
    return { listings: merged, hydrated, transports: [...transports] };
}
const ZENMARKET_BACKED = new Set([
    "Mercari Japan", "JDirectItems Auction", "Rakuten", "Rakuten Rakuma",
]);
async function frontendZenMarketCatalogFetch(marketplace, query, page, signal) {
    if (!ZENMARKET_BACKED.has(marketplace))
        return null;
    return withMarketplaceRelaySlot(async () => {
        const merged = mergeAbortSignals(signal, DIRECT_TIMEOUT_MS + 5_000);
        try {
            const response = await fetch("/api/zenmarket-search", {
                method: "POST",
                credentials: "same-origin",
                cache: "no-store",
                signal: merged.signal,
                headers: { "content-type": "application/json", Accept: "application/json" },
                body: JSON.stringify({ marketplace, query, page }),
            });
            const text = (await response.text()).slice(0, MAX_RESPONSE_CHARS);
            if (!response.ok)
                return null;
            const payload = JSON.parse(text);
            if (!payload.ok || payload.data === undefined || payload.data === null)
                return null;
            return {
                ok: true,
                status: 200,
                url: payload.sourceUrl || frontendMarketplaceUrls(marketplace, query, page)[0],
                contentType: "application/json",
                text: JSON.stringify(payload.data),
                transport: "frontend-api",
            };
        }
        catch {
            return null;
        }
        finally {
            merged.cleanup();
        }
    });
}
// Normal public price-filtered searches provide additional discovery without
// pretending that page=2 returns the next infinite-scroll batch. Use a separate
// cursor namespace for these searches and for an explicitly authorized feed.
const DEPOP_DISCOVERY_BANDS = [[0, 15], [15, 25], [25, 40], [40, 60], [60, 100], [100, 150], [150, 250], [250, 500], [500, 1000], [1000, 100000]];
async function searchDepopContinuation(query, page, cursor, seen, signal) {
    const sourceUrl = frontendMarketplaceUrls("Depop", query, 0)[0];
    const diagnostics = { transport: ["frontend-api"], attemptedUrls: [], readableResponses: 0, readerFallbackUsed: false, hydratedListings: 0 };
    const reply = (listings, message, hasMore, nextCursor, status = "live", totalResults) => ({ marketplace: "Depop", status, message, sourceUrl, listings, hasMore, nextCursor, retryable: true, diagnostics, totalResults });
    const fresh = (records) => dedupeListings(records.filter(isCompleteDepopListing).filter(item => !seen.has((0, market_browse_js_1.listingIdentity)(item))), 120);
    if (page === 0 || cursor?.startsWith("provider:")) {
        try {
            diagnostics.attemptedUrls.push(sourceUrl);
            const response = await frontendApiFetchText(sourceUrl, signal, page === 0 ? { mode: "start" } : { mode: "provider", cursor: cursor.slice(9) });
            if (!response.ok)
                throw new Error("Depop returned an unavailable response.");
            diagnostics.readableResponses++;
            if (response.recoveryTransport === "depop-authorized-feed") {
                const data = JSON.parse(response.text);
                if (!Array.isArray(data.items) || !(data.next_cursor === null || typeof data.next_cursor === "string" && data.next_cursor.length > 0))
                    throw new Error("Invalid feed continuation response.");
                const cards = fresh(data.items.filter(item => item.sold !== true && (!item.status || item.status === "STATUS_ONSALE")).map(item => partialFromRecord({ ...item, title: item.title || String(item.description || "").split(/\r?\n/)[0], size: Array.isArray(item.sizes) ? item.sizes[0] : item.size }, "Depop", sourceUrl)).filter(item => item !== null));
                const token = data.next_cursor === null ? undefined : `provider:${data.next_cursor}`;
                if (data.next_cursor !== null && token === cursor)
                    return reply(cards, "Authorized feed repeated its cursor; retry the current page.", true, cursor, cards.length ? "live" : "unavailable", data.total);
                return reply(cards, `Authorized Depop feed: ${cards.length} new products${data.next_cursor === null ? " · end of results" : ""}.`, data.next_cursor !== null, token, "live", data.total);
            }
            if (page > 0)
                throw new Error("Authorized feed unavailable; cannot mix different cursor sources.");
            const state = (0, marketplace_source_parsers_js_1.parseDepopSearchState)(response.text);
            const parsed = parseResponse(response, "Depop");
            const complete = parsed.filter(isCompleteDepopListing);
            const hydrated = complete.length ? { listings: complete, hydrated: 0 } : await hydrateListingPages(parsed, "Depop", signal, { maxCandidates: 8, maxWorkers: 2 });
            diagnostics.hydratedListings = hydrated.hydrated;
            const cards = fresh(hydrated.listings);
            if (cards.length)
                return reply(cards, `Loaded ${cards.length} Depop products from the public search. Further free discovery uses separate price-filtered searches.`, state.hasMore !== false, "discovery:0", "live", state.totalResults);
            // Preserve existing first-page recovery for readable product sources.
        }
        catch (error) {
            if (signal?.aborted)
                throw error;
            return reply([], error instanceof Error ? error.message : "Depop search unavailable.", true, cursor, "unavailable");
        }
        return reply([], "No validated Depop products in this response. Retry the search.", true, cursor, "unavailable");
    }
    let index = cursor?.startsWith("discovery:") ? Number(cursor.slice(10)) : 0;
    if (!Number.isInteger(index) || index < 0 || index > DEPOP_DISCOVERY_BANDS.length)
        index = 0;
    // Check at most two different public filters per click; retry on transport
    // errors, but advance past an inspected duplicate-only band.
    for (let attempts = 0; attempts < 2 && index < DEPOP_DISCOVERY_BANDS.length; attempts++) {
        const [min, max] = DEPOP_DISCOVERY_BANDS[index];
        const url = new URL(sourceUrl);
        url.searchParams.delete("page");
        url.searchParams.set("priceMin", String(min));
        url.searchParams.set("priceMax", String(max));
        diagnostics.attemptedUrls.push(url.toString());
        try {
            const response = await frontendApiFetchText(url.toString(), signal, { mode: "discovery" });
            if (!response.ok)
                throw new Error("Filtered search unavailable.");
            diagnostics.readableResponses++;
            const all = parseResponse(response, "Depop").filter(isCompleteDepopListing);
            // Refuse a response that demonstrably ignored the requested price filter.
            if (all.some(item => Number(item.price) < min || Number(item.price) > max)) {
                index++;
                continue; // This source ignored the filter; try the next distinct search.
            }
            if (!all.length && (0, marketplace_source_parsers_js_1.parseDepopSearchState)(response.text).hasMore !== false)
                return reply([], "Filtered response did not contain validated products or an explicit empty result; retry.", true, `discovery:${index}`, "unavailable");
            const cards = fresh(all);
            index++;
            if (cards.length)
                return reply(cards, `Additional Depop discovery: ${cards.length} new products in the $${min}–$${max} public price search (not a numbered Depop page).`, index < DEPOP_DISCOVERY_BANDS.length, `discovery:${index}`);
        }
        catch (error) {
            if (signal?.aborted)
                throw error;
            return reply([], error instanceof Error ? error.message : "Filtered search unavailable.", true, `discovery:${index}`, "unavailable");
        }
    }
    return reply([], index < DEPOP_DISCOVERY_BANDS.length ? "No unique products in these price searches (duplicate cards or ignored filters). Continue to check the remaining price bands." : "All configured public price searches checked. True Depop pagination requires an authorized feed.", index < DEPOP_DISCOVERY_BANDS.length, `discovery:${index}`);
}
async function searchMarketplaceFrontend(input) {
    const { marketplace, query, page = 0, mode = "active", signal, scanMode = "standard" } = input;
    const seen = new Set(input.seenIdentities ?? []);
    const isFresh = (item) => !seen.has((0, market_browse_js_1.listingIdentity)(item));
    const freshFirst = (items) => [...items.filter(isFresh), ...items.filter(item => !isFresh(item))];
    const urls = frontendMarketplaceUrls(marketplace, query, page, mode);
    const allMarketsMode = scanMode === "all-markets";
    const useDepopContinuation = (value) => value === "Depop";
    if (useDepopContinuation(marketplace))
        return searchDepopContinuation(query, page, input.cursor, seen, signal);
    const requestLimit = allMarketsMode
        ? (["Depop", "Mercari Japan", "JDirectItems Auction", "Rakuten", "Rakuten Rakuma"].includes(marketplace) ? 2 : 1)
        : (["Depop", "Mercari Japan", "JDirectItems Auction", "Rakuten", "Rakuten Rakuma"].includes(marketplace) ? 3 : 2);
    const values = [];
    const rejected = [];
    let grailedReportedResults;
    let grailedHasMore = false;
    let grailedSearchCompleted = false;
    // ZenMarket's catalog response is compact and already contains paired item
    // codes, titles, images and price markup. Try it once, then use ordinary page
    // sources only when it returns no cards.
    const zenCatalog = await frontendZenMarketCatalogFetch(marketplace, query, page, signal);
    if (zenCatalog) {
        const listings = parseResponse(zenCatalog, marketplace);
        values.push({ response: zenCatalog, responses: [zenCatalog], listings });
    }
    // If a catalog repeats page one, try the existing bounded public-page
    // alternatives rather than allowing old cards to suppress new candidates.
    const hasCatalogCards = values.some((entry) => entry.listings.some(isFresh));
    if (!hasCatalogCards) {
        // Run fallback pages sequentially within one marketplace. The outer search
        // still processes several marketplaces together, but this prevents one
        // marketplace from producing a burst of redundant page requests.
        for (const url of urls.slice(0, requestLimit)) {
            try {
                const responses = [];
                const response = await fetchReadableText(url, signal);
                responses.push(response);
                let listings = parseResponse(response, marketplace);
                if (marketplace === "Depop" && !listings.length && response.transport !== "reader" && jinaApiKey()) {
                    try {
                        const reader = await readerFetchText(url, signal);
                        responses.push(reader);
                        listings = parseResponse(reader, marketplace);
                    }
                    catch { /* preserve the official page response */ }
                }
                values.push({ response, responses, listings });
                if (listings.filter(isFresh).length >= 8)
                    break;
            }
            catch (error) {
                rejected.push(error instanceof Error ? error.message : "Request blocked");
            }
        }
    }
    if (marketplace === "Grailed") {
        const config = values.map((entry) => (0, marketplace_source_parsers_js_1.parseGrailedPublicConfig)(entry.response.text)).find(Boolean)
            || marketplace_source_parsers_js_1.GRAILED_PUBLIC_CONFIG_FALLBACK;
        try {
            const algoliaResponse = await frontendGrailedAlgoliaFetch(config, query, page, mode, signal);
            const meta = grailedSearchMeta(algoliaResponse.text);
            if (!meta.partial && meta.page === page) {
                grailedSearchCompleted = true;
                grailedReportedResults = meta.total;
                grailedHasMore = meta.hasMore;
            }
            const listings = algoliaResponse.ok && grailedSearchCompleted
                ? grailedAlgoliaListings(algoliaResponse.text, mode, algoliaResponse.url) : [];
            // A verified index page is authoritative. Generic HTML can repeat page
            // one; it must not crowd out actual later-page hits before the 40-card cap.
            if (grailedSearchCompleted)
                values.length = 0;
            values.unshift({ response: algoliaResponse, responses: [algoliaResponse], listings });
        }
        catch {
            // Distinguish an unavailable index from an actual empty search.
            grailedSearchCompleted = false;
            grailedReportedResults = undefined;
        }
    }
    const depopState = marketplace === "Depop" ? values.map(entry => (0, marketplace_source_parsers_js_1.parseDepopSearchState)(entry.response.text)).find(state => state.hasMore !== undefined) : undefined;
    const searchListings = dedupeListings(freshFirst(values.flatMap((entry) => entry.listings)), 120);
    const hydrated = await hydrateListingPages(searchListings, marketplace, signal, {
        // Grailed index candidates are hydrated through their official /listings/
        // pages when the public index omits a usable first product photo.
        maxCandidates: allMarketsMode ? 2 : marketplace === "Grailed" ? 8 : marketplace === "Depop" ? 12 : 4,
        maxWorkers: allMarketsMode ? 1 : 3,
    });
    const listings = marketplace === "Grailed"
        ? dedupeListings(freshFirst(hydrated.listings.filter(isCompleteGrailedListing)), MARKETPLACE_PAGE_SIZE)
        : marketplace === "Depop"
            ? dedupeListings(freshFirst(hydrated.listings.filter(isCompleteDepopListing)), MARKETPLACE_PAGE_SIZE)
            : dedupeListings(freshFirst(hydrated.listings.filter(item => Number(item.price) > 0 && item.image && item.title)), 120);
    const transport = [...new Set([
            ...values.flatMap((entry) => entry.responses.map((response) => response.transport)),
            ...hydrated.transports,
        ])];
    const readerFallbackUsed = transport.includes("reader");
    const sourceUrl = urls[0] || analysis_js_1.MARKETPLACE_INFO[marketplace].search(query);
    if (listings.length) {
        const reported = marketplace === "Grailed"
            ? Math.max(listings.length, grailedReportedResults ?? listings.length)
            : undefined;
        return {
            marketplace,
            status: "live",
            message: marketplace === "Grailed"
                ? `Loaded ${listings.length} current, query-relevant Grailed post${listings.length === 1 ? "" : "s"} on page ${page + 1}${grailedHasMore ? " · more current pages available" : ""}${hydrated.hydrated ? ` · ${hydrated.hydrated} product page${hydrated.hydrated === 1 ? "" : "s"} hydrated` : ""}.`
                : `Loaded ${listings.length} real listing${listings.length === 1 ? "" : "s"} through the frontend marketplace API and official public page sources${readerFallbackUsed ? " with readable-page recovery" : ""}${hydrated.hydrated ? `; enriched ${hydrated.hydrated} product page${hydrated.hydrated === 1 ? "" : "s"}` : ""}.`,
            sourceUrl,
            listings,
            hasMore: marketplace === "Grailed" ? grailedHasMore : (depopState?.hasMore ?? true) && page + 1 < MAX_MARKETPLACE_PAGES,
            nextCursor: depopState?.nextCursor,
            retryable: marketplace === "Depop",
            totalResults: depopState?.totalResults ?? reported,
            diagnostics: {
                transport,
                attemptedUrls: urls,
                readableResponses: values.length,
                readerFallbackUsed,
                hydratedListings: hydrated.hydrated,
                reportedResults: reported,
            },
        };
    }
    if (marketplace === "Grailed" && grailedSearchCompleted) {
        const reported = Math.max(0, grailedReportedResults ?? 0);
        return {
            marketplace,
            status: "live",
            message: reported > 0
                ? `${reported} Grailed posts matched, but no card passed strict product-photo and price validation after product-page hydration.`
                : "0 Grailed posts matched this search.",
            sourceUrl,
            listings: [],
            hasMore: grailedHasMore,
            totalResults: reported,
            diagnostics: {
                transport, attemptedUrls: urls, readableResponses: values.length, readerFallbackUsed,
                hydratedListings: hydrated.hydrated, reportedResults: reported,
            },
        };
    }
    if (marketplace === "Grailed") {
        return {
            marketplace,
            status: "unavailable",
            message: "No Grailed posts loaded after the bounded public page and listing-index checks. Retry the search or open the live Grailed link; no placeholder cards were created.",
            sourceUrl,
            listings: [],
            hasMore: false,
            totalResults: undefined,
            diagnostics: {
                transport,
                attemptedUrls: urls,
                readableResponses: values.length,
                readerFallbackUsed,
                hydratedListings: 0,
                reportedResults: 0,
            },
        };
    }
    return {
        marketplace,
        status: "unavailable",
        message: marketplace === "Depop"
            ? (rejected.find((entry) => /timeout|network|reader|indexed/i.test(entry))
                || "No current Depop product cards matched this search after checking the live page, public catalog data, readable page content, and indexed product links. Open the live search link to review the query directly.")
            : `No readable ${marketplace} cards were found through the frontend marketplace API or official page-source fallbacks.`,
        sourceUrl,
        listings: [],
        hasMore: false,
        diagnostics: {
            transport,
            attemptedUrls: urls,
            readableResponses: values.length,
            readerFallbackUsed,
            hydratedListings: 0,
            reportedResults: grailedReportedResults,
        },
    };
}
function outsideSource(url) {
    try {
        const host = new URL(url).hostname.toLowerCase().replace(/^www\./, "");
        if (host.endsWith("ebay.com"))
            return "eBay";
        if (host.endsWith("mercari.com"))
            return "Mercari US";
        if (host.endsWith("facebook.com"))
            return "Facebook Marketplace";
        return host;
    }
    catch {
        return "Outside marketplace";
    }
}
function supportedHost(url) {
    try {
        const host = new URL(url).hostname.toLowerCase();
        return [
            "depop.com", "grailed.com", "poshmark.com", "jp.mercari.com", "zenmarket.jp",
            "rakuten.co.jp", "fril.jp", "globalbunjang.com", "superbuy.com", "goofish.com",
        ].some((domain) => host === domain || host.endsWith(`.${domain}`));
    }
    catch {
        return false;
    }
}
async function searchJina(query, signal) {
    const key = jinaApiKey();
    if (!key)
        return [];
    const merged = mergeAbortSignals(signal, READER_TIMEOUT_MS);
    try {
        const response = await fetch(`https://s.jina.ai/?q=${encodeURIComponent(query)}`, {
            mode: "cors",
            credentials: "omit",
            cache: "no-store",
            signal: merged.signal,
            headers: {
                Accept: "application/json,text/plain;q=0.9,*/*;q=0.5",
                ...(key ? { Authorization: `Bearer ${key}` } : {}),
            },
        });
        const text = (await response.text()).slice(0, MAX_RESPONSE_CHARS);
        if (!response.ok)
            throw new Error(`Search reader HTTP ${response.status}`);
        const results = [];
        try {
            const value = JSON.parse(text);
            walkJson(value, (record) => {
                const url = stringValue(record.url) || stringValue(record.link);
                const title = stringValue(record.title) || stringValue(record.name);
                if (!url || !title)
                    return;
                results.push({
                    title,
                    url,
                    description: stringValue(record.description) || stringValue(record.content) || stringValue(record.snippet),
                    image: safeImage(stringValue(record.image) || stringValue(record.thumbnail), url),
                });
            });
        }
        catch {
            for (const match of text.matchAll(/\[([^\]]{3,300})\]\((https?:\/\/[^)\s]+)\)/g)) {
                results.push({ title: match[1], url: match[2], description: "", image: "" });
            }
        }
        return [...new Map(results.map((item) => [item.url, item])).values()].slice(0, 12);
    }
    finally {
        merged.cleanup();
    }
}
async function searchAiWebFrontend(input) {
    const literal = input.query.trim();
    const queries = [...new Set([literal, ...(input.queries || [])].map((value) => value.trim()).filter(Boolean))].slice(0, 5);
    const targets = [
        { name: "eBay", url: (q) => `https://www.ebay.com/sch/i.html?_nkw=${encodeURIComponent(q)}&_sop=10` },
        { name: "Mercari US", url: (q) => `https://www.mercari.com/search/?keyword=${encodeURIComponent(q)}` },
        { name: "Facebook Marketplace", url: (q) => `https://www.facebook.com/marketplace/search/?query=${encodeURIComponent(q)}` },
    ];
    const candidates = [];
    const targetedAttempts = await Promise.allSettled(targets.flatMap((target) => queries.slice(0, 2).map(async (query) => {
        const url = target.url(query);
        const response = await fetchReadableText(url, input.signal);
        const text = response.text;
        const document = /<html|<body|<a\b/i.test(text) ? new DOMParser().parseFromString(text, "text/html") : null;
        if (document) {
            for (const anchor of document.querySelectorAll("a[href]")) {
                const href = absoluteUrl(anchor.getAttribute("href") || "", response.url);
                if (!href)
                    continue;
                const allowed = target.name === "eBay" ? /\/itm\//.test(href)
                    : target.name === "Mercari US" ? /\/us\/item\//.test(href)
                        : /\/marketplace\/item\//.test(href);
                if (!allowed)
                    continue;
                const container = anchor.closest("article,li,[class*='item'],[class*='card'],[class*='product']") || anchor;
                candidates.push({
                    title: (anchor.getAttribute("title") || anchor.getAttribute("aria-label") || container.textContent || "Listing").replace(/\s+/g, " ").trim().slice(0, 300),
                    url: href,
                    description: (container.textContent || "").replace(/\s+/g, " ").trim().slice(0, 900),
                    image: bestPublicImageFromElement(container, response.url),
                });
            }
        }
        for (const match of text.matchAll(/\[([^\]]{3,300})\]\((https?:\/\/[^)\s]+)\)/g)) {
            const href = absoluteUrl(match[2], response.url);
            if (!href)
                continue;
            const allowed = target.name === "eBay" ? /\/itm\//.test(href)
                : target.name === "Mercari US" ? /\/us\/item\//.test(href)
                    : /\/marketplace\/item\//.test(href);
            if (!allowed)
                continue;
            const start = Math.max(0, (match.index || 0) - 180);
            const end = Math.min(text.length, (match.index || 0) + match[0].length + 420);
            candidates.push({
                title: match[1].replace(/\s+/g, " ").trim(),
                url: href,
                description: text.slice(start, end).replace(/\s+/g, " ").trim(),
                image: "",
            });
        }
    })));
    void targetedAttempts;
    const jinaAttempts = await Promise.allSettled(queries.slice(0, 3).map((query) => searchJina(`${query} (site:ebay.com/itm OR site:mercari.com/us/item OR site:facebook.com/marketplace/item)`, input.signal)));
    for (const attempt of jinaAttempts) {
        if (attempt.status === "fulfilled")
            candidates.push(...attempt.value);
    }
    const unique = [...new Map(candidates
            .filter((item) => item.url && !supportedHost(item.url))
            .map((item) => [item.url, item])).values()].slice(0, 18);
    const hydrated = await Promise.allSettled(unique.map(async (item) => {
        let title = item.title;
        let description = item.description;
        let image = item.image;
        let price = (0, public_listing_record_js_1.priceFromPublicText)(`${title} ${description}`).amount;
        try {
            const response = await fetchReadableText(item.url, input.signal, { allowReader: false });
            const sourceName = outsideSource(item.url);
            const generic = parseHtml(response.text, "Depop", response.url)[0];
            title = String(generic?.title || title);
            description = String(generic?.description || description);
            image = safeImage(String(generic?.image || image), item.url);
            price = Number(generic?.price) || (0, public_listing_record_js_1.priceFromPublicText)(response.text).amount || price;
            return {
                id: `web-${item.url}`,
                marketplace: "Depop",
                sourceName,
                sourceHost: new URL(item.url).hostname,
                webDiscovered: true,
                title,
                brand: "Unspecified",
                price,
                shipping: 0,
                condition: price > 0 ? "Check listing" : "Price unavailable — open source",
                size: "Unknown",
                articleType: (0, apparel_js_1.inferApparelType)(title, description),
                image,
                url: item.url,
                description,
                live: true,
            };
        }
        catch {
            return {
                id: `web-${item.url}`,
                marketplace: "Depop",
                sourceName: outsideSource(item.url),
                sourceHost: new URL(item.url).hostname,
                webDiscovered: true,
                title,
                brand: "Unspecified",
                price,
                shipping: 0,
                condition: price > 0 ? "Check listing" : "Price unavailable — open source",
                size: "Unknown",
                articleType: (0, apparel_js_1.inferApparelType)(title, description),
                image: safeImage(image, item.url),
                url: item.url,
                description,
                live: true,
            };
        }
    }));
    const listings = dedupeListings(hydrated.flatMap((attempt) => attempt.status === "fulfilled" ? [attempt.value] : []), 18);
    return {
        searches: queries,
        listings,
        discoveredCount: unique.length,
        discoveryMode: "bounded frontend API + official-page parsing + readable/indexed fallbacks",
        targetedSecondhandSources: targets.map((target) => target.name),
    };
}
/** Unified server search. The main browse screen uses this instead of raw HTML relay. */
async function searchMarketplaceApi(input) {
    const { marketplace, query, page = 0, cursor, signal, seenIdentities = [] } = input;
    const response = await fetch("/api/market-search", {
        method: "POST", credentials: "same-origin", cache: "no-store", signal,
        headers: { "content-type": "application/json", accept: "application/json" },
        body: JSON.stringify({ query, markets: [marketplace], page: page + 1, cursors: cursor ? { [marketplace]: cursor } : {}, seen: { [marketplace]: [...new Set(seenIdentities)].slice(-1200) } }),
    });
    const data = await response.json();
    const result = data.sources?.find(entry => entry.marketplace === marketplace);
    if (!result || !Array.isArray(result.listings))
        throw new Error(data.error || `Marketplace API HTTP ${response.status}`);
    return result;
}

},
"_shared/resale-marketplace-v32/lib/public-listing-record.js": (exports, __load) => {
"use strict";
Object.defineProperty(exports, "__esModule", { value: true });
exports.priceFromPublicText = priceFromPublicText;
exports.normalizePublicListingRecord = normalizePublicListingRecord;
function text(value) {
    return typeof value === "string"
        ? value
            .replace(/<[^>]*>/g, " ")
            .replaceAll("&amp;", "&")
            .replaceAll("&quot;", '"')
            .replaceAll("&#x27;", "'")
            .replaceAll("&yen;", "¥")
            .replaceAll("&#165;", "¥")
            .replaceAll("&#xA5;", "¥")
            .replaceAll("&euro;", "€")
            .replaceAll("&pound;", "£")
            .replace(/\s+/g, " ")
            .trim()
        : "";
}
function positiveNumber(value) {
    const parsed = Number.parseFloat(String(value ?? "").replace(/[^\d.]/g, ""));
    return Number.isFinite(parsed) && parsed > 0 ? parsed : 0;
}
function objectRecord(value) {
    return value && typeof value === "object" && !Array.isArray(value)
        ? value
        : undefined;
}
function nestedText(value, ...keys) {
    const record = objectRecord(value);
    if (!record)
        return text(value);
    for (const key of keys) {
        const found = text(record[key]);
        if (found)
            return found;
    }
    return "";
}
function absolute(value, base) {
    if (typeof value !== "string" || !value)
        return "";
    try {
        return new URL(value.replaceAll("&amp;", "&").replaceAll("\\/", "/"), base).toString();
    }
    catch {
        return "";
    }
}
function money(value) {
    const record = objectRecord(value);
    if (!record)
        return { amount: positiveNumber(value), currency: "" };
    const currency = text(record.currency) || text(record.currencyCode) || text(record.priceCurrency)
        || text(record.currency_code) || text(record.currencyName) || text(record.currency_name);
    const cents = positiveNumber(record.cents) || positiveNumber(record.minorUnits)
        || positiveNumber(record.minor_units);
    if (cents)
        return { amount: cents / 100, currency };
    return {
        amount: positiveNumber(record.amount) || positiveNumber(record.value)
            || positiveNumber(record.price) || positiveNumber(record.current)
            || positiveNumber(record.priceAmount) || positiveNumber(record.price_amount)
            || positiveNumber(record.formatted) || positiveNumber(record.display),
        currency,
    };
}
function firstMoney(values) {
    for (const value of values) {
        const candidate = money(value);
        if (candidate.amount > 0)
            return candidate;
    }
    return { amount: 0, currency: "" };
}
function genericImage(value, base) {
    if (typeof value === "string")
        return absolute(value, base);
    if (Array.isArray(value)) {
        for (const child of value) {
            const found = genericImage(child, base);
            if (found)
                return found;
        }
        return "";
    }
    const record = objectRecord(value);
    if (!record)
        return "";
    for (const key of ["url", "src", "imageUrl", "image_url", "full", "large", "medium", "original",
        "original_url", "originalUrl", "large_url", "largeUrl", "medium_url", "mediumUrl", "path"]) {
        const found = genericImage(record[key], base);
        if (found)
            return found;
    }
    // Depop preview/picture objects use numeric width keys such as 320, 640,
    // 960 and 1280. Prefer the largest public rendition for analysis cards.
    for (const key of Object.keys(record).filter((key) => /^\d{2,4}$/.test(key)).sort((a, b) => Number(b) - Number(a))) {
        const found = genericImage(record[key], base);
        if (found)
            return found;
    }
    return "";
}
function priceFromPublicText(value) {
    const source = text(value);
    const patterns = [
        // Match explicit Chinese-yuan prefixes before the generic yen symbol.
        ["CNY", /(?:CNY|RMB|CN¥|CN￥|元)\s*([\d,.]+)/i],
        ["JPY", /(?:JPY|JP¥|JP￥|(?<!CN)[¥￥])\s*([\d,.]+)/i],
        ["JPY", /([\d,.]+)\s*(?:JPY|円)/i],
        ["KRW", /(?:KRW|₩)\s*([\d,.]+)/i],
        ["KRW", /([\d,.]+)\s*(?:KRW|원)/i],
        ["EUR", /(?:EUR|€)\s*([\d,.]+)/i],
        ["GBP", /(?:GBP|£)\s*([\d,.]+)/i],
        ["USD", /(?:USD|US\$|\$)\s*([\d,.]+)/i],
    ];
    for (const [currency, pattern] of patterns) {
        const amount = positiveNumber(source.match(pattern)?.[1]);
        if (amount)
            return { amount, currency };
    }
    return { amount: 0, currency: "" };
}
function listedField(record) {
    for (const key of [
        "created_at", "createdAt", "dateCreated", "date_created", "listed_at", "listedAt",
        "published_at", "publishedAt", "datePublished", "publication_date", "creationDate",
        "creation_date", "onlineSince", "startTime", "start_time", "timestamp",
    ]) {
        if (record[key] !== undefined && record[key] !== null && record[key] !== "") {
            return { listedAtValue: record[key], listedAtField: key };
        }
    }
    return {};
}
function normalizePublicListingRecord(record, marketplace, pageUrl) {
    const offerRaw = record.offers;
    const offer = offerRaw && typeof offerRaw === "object"
        ? (Array.isArray(offerRaw) ? objectRecord(offerRaw[0]) : objectRecord(offerRaw))
        : undefined;
    const pricingBreakdown = objectRecord(record.pricingBreakdown) || objectRecord(record.pricing_breakdown);
    const chosen = firstMoney([
        record.sold_price, record.soldPrice, record.currentPrice, record.current_price,
        record.buyoutPrice, record.buyout_price, record.buyNowPrice, record.buy_now_price,
        record.itemPrice, record.item_price, record.priceYen, record.price_yen,
        record.soldAmount, record.sold_amount, record.currentAmount, record.current_amount,
        record.startPrice, record.start_price, record.price, record.listing_price,
        record.original_price, offer?.price, offer?.lowPrice,
        pricingBreakdown?.fullPrice, pricingBreakdown?.sellerPrice,
    ]);
    const currency = chosen.currency || text(record.currency) || text(record.priceCurrency)
        || text(record.currencyCode) || text(offer?.priceCurrency)
        || (["Mercari Japan", "JDirectItems Auction", "Rakuten", "Rakuten Rakuma"].includes(marketplace) ? "JPY"
            : marketplace === "Bunjang" ? "KRW" : marketplace === "Goofish" ? "CNY" : "USD");
    const title = text(record.name) || text(record.title) || text(record.display_title)
        || text(record.ClearTitle) || text(record.clearTitle) || text(record.TranslatedTitle)
        || text(record.product_name) || text(record.productName) || text(record.itemName)
        || text(record.ItemTitle) || text(record.item_name) || text(record.auctionTitle) || text(record.productTitle)
        || text(record.itemTitle) || text(record.subject);
    const recordId = text(record.itemId) || text(record.ItemCode) || text(record.itemCode)
        || text(record.item_id) || text(record.productId) || text(record.ProductCode)
        || text(record.product_id) || text(record.objectID) || text(record.id);
    const generatedUrl = marketplace === "Goofish" && recordId
        ? `https://www.goofish.com/item?id=${encodeURIComponent(recordId)}`
        : marketplace === "Mercari Japan" && /^m\d+$/i.test(recordId)
            ? `https://jp.mercari.com/en/item/${recordId}`
            : marketplace === "Depop" && text(record.slug)
                ? `https://www.depop.com/products/${text(record.slug).replace(/^\/+|\/+$/g, "")}/`
                : "";
    const explicitUrl = record.url || record.web_url || record.path || record.pretty_path || record.prettyPath
        || record.productUrl || record.product_url
        || record.itemUrl || record.item_url || record.detailUrl || record.detail_url
        || record.shareUrl || record.share_url || generatedUrl;
    const rawUrl = absolute(explicitUrl, pageUrl);
    // Search-page state frequently contains useful product records before a price
    // is hydrated. Keep those real records so the frontend can merge card HTML
    // and, when needed, fetch the canonical listing page for the missing fields.
    // Never turn an arbitrary state object into a listing by falling back to the
    // search-page URL itself.
    if (!title || !rawUrl)
        return null;
    const brandRaw = record.brand;
    const brand = text(brandRaw) || nestedText(brandRaw, "name", "localizedName", "label");
    const category = [
        nestedText(record.category, "localizedName", "name", "label"),
        nestedText(record.subcategory, "localizedName", "name", "label"),
        nestedText(record.product_type, "localizedName", "name", "label"),
        text(record.productType), text(record.item_type), text(record.itemType),
        text(record.department), text(record.taxonomy),
    ].filter(Boolean).join(" ");
    const description = text(record.description) || text(record.localizedDescription)
        || text(record.originalDescription) || text(record.shortDescription)
        || text(record.itemDescription) || text(record.item_description);
    const imageRaw = record.image || record.imageUrl || record.ImageUrl || record.PreviewImageUrl
        || record.image_url || record.cover_image || record.cover_photo || record.coverPhoto
        || record.thumbnail || record.thumbnailUrl || record.ThumbnailUrl || record.thumbnail_url || record.imagePath
        || record.thumbnails || record.pictures || record.images || record.photos;
    const image = genericImage(imageRaw, pageUrl);
    const displayTitle = title;
    return {
        title: displayTitle,
        brand,
        amount: chosen.amount,
        currency,
        rawUrl,
        category,
        description,
        image,
        condition: nestedText(record.condition, "description", "localizedName", "name", "label")
            || text(record.itemCondition) || text(record.item_condition),
        size: text(record.measurementFormatted)
            || nestedText(record.size, "measurementFormatted", "size", "localizedName", "name", "label")
            || text(record.display_size) || text(record.itemSize),
        ...listedField(record),
    };
}

},
"_shared/resale-marketplace-v32/lib/market-browse.js": (exports, __load) => {
"use strict";
Object.defineProperty(exports, "__esModule", { value: true });
exports.BROWSE_DEPTH = void 0;
exports.planBrowseQueries = planBrowseQueries;
exports.listingIdentity = listingIdentity;
exports.uniqueBrowseListings = uniqueBrowseListings;
exports.newListingKeys = newListingKeys;
exports.browseResultWindow = browseResultWindow;
exports.newBrowseStreams = newBrowseStreams;
exports.browseMarketStreams = browseMarketStreams;
exports.BROWSE_DEPTH = { quick: { variants: 1, pages: 1 }, smart: { variants: 2, pages: 2 }, deep: { variants: 3, pages: 3 } };
const JAPAN = new Set(["Mercari Japan", "JDirectItems Auction", "Rakuten", "Rakuten Rakuma"]);
const JAPANESE = [
    [/\ba bathing ape\b|\bbape\b/gi, "アベイシングエイプ"], [/\bsupreme\b/gi, "シュプリーム"],
    [/\braf simons\b/gi, "ラフシモンズ"], [/\bvivienne westwood\b/gi, "ヴィヴィアンウエストウッド"],
    [/\balexander mcqueen\b/gi, "アレキサンダーマックイーン"], [/\bcomme des gar[cç]ons\b|\bcdg\b/gi, "コムデギャルソン"],
    [/\bissey miyake\b/gi, "イッセイミヤケ"], [/\bthe north face\b/gi, "ノースフェイス"],
    [/\bbox logo\b/gi, "ボックスロゴ"], [/\bshark\b/gi, "シャーク"],
    [/\bt[ -]?shirts?\b|\btees?\b/gi, "Tシャツ"], [/\bhoodies?\b/gi, "パーカー"],
    [/\bsweatshirts?\b/gi, "スウェット"], [/\bjackets?\b/gi, "ジャケット"], [/\bshirts?\b/gi, "シャツ"],
    [/\bvintage\b/gi, "ヴィンテージ"], [/\barchive\b/gi, "アーカイブ"],
];
function planBrowseQueries(market, query, category, depth, ai = []) {
    const normalize = (s) => s.normalize("NFKC").replace(/\s+/g, " ").trim().slice(0, 160);
    const attach = (s) => {
        const labels = { "T-Shirts": "T-shirt", "Long Sleeve T-Shirts": "long sleeve tee", "Sweatshirts": "sweatshirt", "Hoodies": "hoodie", "Sweaters & Knitwear": "sweater", "Shirts & Button-Ups": "shirt", "Jackets & Coats": "jacket", "Dresses & Skirts": "dress", "Tank Tops": "tank top" };
        const cat = category === "All clothing" ? "" : labels[category] || category.trim();
        return normalize(cat && !s.toLowerCase().includes(cat.toLowerCase()) && !(cat === "T-shirt" && /\b(?:tee|t[ -]?shirt)s?\b/i.test(s)) ? `${s} ${cat}` : s);
    };
    const literal = attach(query.trim().replace(/\b(t[ -]?shirts?|tees?)\s+\1\b/gi, "$1") || (category === "All clothing" ? "clothing" : ""));
    const candidates = [literal];
    if (JAPAN.has(market))
        candidates.push(JAPANESE.reduce((s, [pattern, replacement]) => s.replace(pattern, replacement), literal));
    candidates.push(...ai.filter(s => s.trim()).map(attach));
    const synonym = literal.replace(/\ba bathing ape\b/i, "BAPE").replace(/\bt[ -]?shirts?\b/i, "tee");
    candidates.push(synonym);
    const reverse = literal.replace(/\bbape\b/i, "A Bathing Ape").replace(/\btees?\b/i, "T-shirt").replace(/\bcdg\b/i, "Comme des Garçons");
    candidates.push(reverse);
    return [...new Map(candidates.map(s => [normalize(s).toLowerCase(), normalize(s)])).values()].filter(Boolean).slice(0, exports.BROWSE_DEPTH[depth].variants);
}
function listingIdentity(item) {
    const raw = item.url || "";
    try {
        const u = new URL(raw);
        const host = u.hostname.toLowerCase().replace(/^www\./, "");
        const path = u.pathname.replace(/\/$/, "");
        const code = u.searchParams.get("itemCode") || u.searchParams.get("itemcode");
        if (host === "zenmarket.jp" && code)
            return `${item.marketplace}:${code}`;
        if (host === "jp.mercari.com")
            return `Mercari Japan:${path.split("/").pop()}`;
        if ((host === "auctions.yahoo.co.jp" || host === "page.auctions.yahoo.co.jp") && /\/auction\//.test(path))
            return `JDirectItems Auction:${path.split("/").pop()}`;
        if (host === "item.fril.jp")
            return `Rakuten Rakuma:${path.split("/").pop()}`;
        if (host === "item.rakuten.co.jp")
            return `Rakuten:${path.slice(1).replace("/", ":")}`;
        if (host === "grailed.com")
            return `Grailed:${path.match(/\/listings\/(\d+)/)?.[1] || path}`;
        if (host === "poshmark.com")
            return `Poshmark:${path.match(/(?:-|\/)([a-f0-9]{24})$/i)?.[1] || path}`;
        return `${host}${path}`;
    }
    catch {
        return item.id || raw;
    }
}
function uniqueBrowseListings(items) {
    const out = new Map();
    for (const item of items) {
        const key = listingIdentity(item);
        if (key && item.url && !out.has(key))
            out.set(key, item);
    }
    return [...out.values()];
}
// Keep the result window independent of the upstream cursor. A successful
// continuation may append cards beyond the initial render limit or be re-sorted.
function newListingKeys(previous, current) {
    const existing = new Set(previous.map(listingIdentity));
    return [...new Set(current.map(listingIdentity).filter(key => key && !existing.has(key)))];
}
function browseResultWindow(matching, latestKeys, scope, limit) {
    const keys = new Set(latestKeys);
    const latest = matching.filter(item => keys.has(listingIdentity(item)));
    const selected = scope === "latest" ? latest : matching;
    return { latest, total: selected.length, cards: selected.slice(0, Math.max(0, limit)) };
}
function newBrowseStreams(queries) {
    return queries.map(query => ({ query, nextPage: 0, repeated: 0, failures: 0, done: false, seen: [] }));
}
async function browseMarketStreams(streams, depth, fetchPage, signal) {
    const next = streams.map(s => ({ ...s, seen: [...s.seen] }));
    const pages = [];
    const listings = [];
    let attempted = 0;
    // Round robin: each variant gets a turn before any variant takes another page.
    for (let round = 0; round < exports.BROWSE_DEPTH[depth].pages; round++) {
        for (const stream of next) {
            if (signal?.aborted)
                throw new DOMException("Search cancelled", "AbortError");
            if (stream.done || stream.nextPage >= 20 || (stream.failures > 0 || stream.paused) && round > 0)
                continue;
            attempted++;
            let result;
            try {
                result = await fetchPage(stream.query, stream.nextPage, stream.seen, stream.cursor);
            }
            catch (error) {
                result = { status: "error", message: String(error), listings: [], hasMore: false, sourceUrl: "" };
            }
            if (signal?.aborted)
                throw new DOMException("Search cancelled", "AbortError");
            pages.push(result);
            if (result.status !== "live") {
                // An adapter may have checked earlier discovery buckets before an error.
                if (result.nextCursor)
                    stream.cursor = result.nextCursor;
                stream.failures++;
                if (stream.failures >= 2)
                    stream.paused = true;
                if (result.retryable)
                    stream.paused = true;
                continue;
            }
            stream.failures = 0;
            stream.paused = false;
            const seen = new Set(stream.seen);
            const fresh = uniqueBrowseListings(result.listings).filter(item => !seen.has(listingIdentity(item)));
            stream.seen.push(...fresh.map(listingIdentity));
            listings.push(...fresh);
            stream.repeated = fresh.length ? 0 : stream.repeated + 1;
            if (result.nextCursor)
                stream.cursor = result.nextCursor;
            if (!fresh.length && result.hasMore && result.retryable) {
                stream.paused = true;
                // Keep the visible page number until actual new cards arrive.
                continue;
            }
            stream.nextPage++;
            stream.done = !result.hasMore || stream.nextPage >= 20 || stream.seen.length >= 600;
            if (!stream.done && stream.repeated >= 2)
                stream.paused = true;
        }
    }
    return { streams: next, pages, listings: uniqueBrowseListings(listings), attempted, hasMore: next.some(s => !s.done && s.nextPage < 20) };
}

},
"_shared/resale-marketplace-v32/lib/apparel.js": (exports, __load) => {
"use strict";
Object.defineProperty(exports, "__esModule", { value: true });
exports.APPAREL_TYPES = void 0;
exports.inferApparelType = inferApparelType;
exports.apparelSearchTerm = apparelSearchTerm;
exports.APPAREL_TYPES = [
    "T-Shirts",
    "Long Sleeve T-Shirts",
    "Sweatshirts",
    "Hoodies",
    "Sweaters & Knitwear",
    "Shirts & Button-Ups",
    "Polos",
    "Tank Tops",
    "Jackets & Coats",
    "Jeans",
    "Pants",
    "Shorts",
    "Dresses & Skirts",
    "Shoes",
    "Bags",
    "Accessories",
];
const APPAREL_PATTERNS = [
    { type: "Hoodies", pattern: /\b(?:hoodie|hooded sweatshirt|hooded top|pullover hood|zip[- ]?up hood)\b/i },
    { type: "Sweatshirts", pattern: /\b(?:sweatshirt|sweat shirt|crewneck|crew neck|quarter[- ]?zip|half[- ]?zip)\b/i },
    { type: "Long Sleeve T-Shirts", pattern: /\b(?:long[- ]?sleeve(?:d)?(?: t[- ]?shirt| tee)?|l\/s tee|ls tee)\b/i },
    { type: "T-Shirts", pattern: /\b(?:t[- ]?shirts?|tees?|tee shirts?|graphic tee|boxy tee|short[- ]?sleeve tee)\b/i },
    { type: "Sweaters & Knitwear", pattern: /\b(?:sweater|knitwear|knit|cardigan|jumper|mohair|pullover)\b/i },
    { type: "Polos", pattern: /\b(?:polo(?: shirt)?|rugby shirt)\b/i },
    { type: "Tank Tops", pattern: /\b(?:tank top|sleeveless top|singlet|vest top)\b/i },
    { type: "Shirts & Button-Ups", pattern: /\b(?:button[- ]?up|button[- ]?down|dress shirt|overshirt|flannel|camp collar|short[- ]?sleeve shirt|long[- ]?sleeve shirt|shirt)\b/i },
    { type: "Jackets & Coats", pattern: /\b(?:jacket|coat|parka|anorak|windbreaker|bomber|blazer|puffer|trucker jacket|varsity jacket|shell jacket)\b/i },
    { type: "Jeans", pattern: /\b(?:jeans?|denim pants?|denim trousers?)\b/i },
    { type: "Shorts", pattern: /\b(?:shorts?|swim trunks?|boardshorts?)\b/i },
    { type: "Pants", pattern: /\b(?:pants?|trousers?|cargo pants?|chinos?|sweatpants?|joggers?)\b/i },
    { type: "Dresses & Skirts", pattern: /\b(?:dress|skirt|gown|mini dress|midi dress|maxi dress)\b/i },
    { type: "Shoes", pattern: /\b(?:shoes?|sneakers?|boots?|loafers?|sandals?|slides?|trainers?)\b/i },
    { type: "Bags", pattern: /\b(?:bag|backpack|tote|duffle|duffel|messenger|crossbody|shoulder bag|waist bag|pouch)\b/i },
    { type: "Accessories", pattern: /\b(?:hat|cap|beanie|belt|wallet|scarf|gloves?|sunglasses|jewelry|necklace|bracelet|ring|watch|accessor(?:y|ies))\b/i },
];
function inferApparelType(...values) {
    const haystack = values
        .filter((value) => typeof value === "string" && Boolean(value.trim()))
        .join(" ")
        .replace(/[_/]+/g, " ");
    if (!haystack)
        return undefined;
    const english = APPAREL_PATTERNS.find(({ pattern }) => pattern.test(haystack))?.type;
    if (english)
        return english;
    const local = [
        ["Long Sleeve T-Shirts", /長袖.{0,5}[TＴ]シャツ/], ["T-Shirts", /[TＴ]シャツ|티셔츠/],
        ["Hoodies", /パーカー|후드티/], ["Sweatshirts", /スウェット|トレーナー|맨투맨/],
        ["Jackets & Coats", /ジャケット|コート|ブルゾン|재킷|자켓/], ["Sweaters & Knitwear", /ニット|セーター|カーディガン/],
        ["Shirts & Button-Ups", /シャツ|셔츠/], ["Jeans", /ジーンズ|デニムパンツ/], ["Pants", /パンツ|ズボン/],
        ["Shoes", /スニーカー|シューズ/], ["Bags", /バッグ/],
    ];
    return local.find(([, pattern]) => pattern.test(haystack))?.[0];
}
function apparelSearchTerm(filter) {
    return filter === "All" || filter === "All clothing" ? "" : filter.trim();
}

},
"_shared/resale-marketplace-v32/lib/zenmarket-source-parsers.js": (exports, __load) => {
"use strict";
Object.defineProperty(exports, "__esModule", { value: true });
exports.isZenMarketChallengeSource = isZenMarketChallengeSource;
exports.unwrapZenMarketPayload = unwrapZenMarketPayload;
exports.zenMarketCanonicalUrl = zenMarketCanonicalUrl;
exports.parseZenMarketPageSource = parseZenMarketPageSource;
exports.zenMarketCatalogRecords = zenMarketCatalogRecords;
exports.parseOfficialStorePageSource = parseOfficialStorePageSource;
exports.zenMarketPayloadHasItems = zenMarketPayloadHasItems;
/** Reject Cloudflare challenge pages and ZenMarket ASP.NET error envelopes before parsing. */
function isZenMarketChallengeSource(source) {
    const sample = source.slice(0, 260_000);
    return /<title>\s*Just a moment\.\.\.|cf-chl-|challenge-platform|Enable JavaScript and cookies to continue|checking your browser|verify you are human|access denied|There was an error processing the request|\"ExceptionType\"\s*:\s*\"\"/i.test(sample);
}
const ZENMARKET_PRODUCT_PATH = {
    "Mercari Japan": "mercariproduct.aspx",
    "JDirectItems Auction": "auction.aspx",
    Rakuten: "rakutenproduct.aspx",
    "Rakuten Rakuma": "rakumaproduct.aspx",
};
function objectRecord(value) {
    return value && typeof value === "object" && !Array.isArray(value) ? value : null;
}
function valueOf(record, keys) {
    for (const key of keys)
        if (record[key] !== undefined && record[key] !== null)
            return record[key];
    const lower = new Map(Object.entries(record).map(([key, value]) => [key.toLowerCase(), value]));
    for (const key of keys) {
        const value = lower.get(key.toLowerCase());
        if (value !== undefined && value !== null)
            return value;
    }
    return undefined;
}
function textOf(record, keys) {
    const value = valueOf(record, keys);
    if (typeof value === "string")
        return value.trim();
    if (typeof value === "number" && Number.isFinite(value))
        return String(value);
    return "";
}
function priceFromControl(value) {
    const patterns = [
        ["JPY", /data-(?:jpy|yen)=["']([\d,.]+)["']/i],
        ["USD", /data-(?:usd|dollar)=["']([\d,.]+)["']/i],
        ["EUR", /data-eur=["']([\d,.]+)["']/i],
        ["JPY", /(?:JPY|JP¥|¥|￥)\s*([\d,.]+)/i],
        ["JPY", /([\d,.]+)\s*(?:JPY|円)/i],
        ["USD", /(?:USD|US\$|\$)\s*([\d,.]+)/i],
        ["EUR", /(?:EUR|€)\s*([\d,.]+)/i],
    ];
    for (const [currency, pattern] of patterns) {
        const amount = Number.parseFloat(value.match(pattern)?.[1]?.replaceAll(",", "") || "0");
        if (Number.isFinite(amount) && amount > 0)
            return { amount, currency };
    }
    return { amount: 0, currency: "JPY" };
}
function unwrapZenMarketPayload(value) {
    let current = value;
    for (let index = 0; index < 5; index += 1) {
        if (typeof current === "string") {
            const clean = current.trim();
            if (!/^[\[{]/.test(clean))
                break;
            try {
                current = JSON.parse(clean);
                continue;
            }
            catch {
                break;
            }
        }
        const record = objectRecord(current);
        if (!record)
            break;
        const wrapped = valueOf(record, ["d"]);
        if (wrapped !== undefined) {
            current = wrapped;
            continue;
        }
        if (Object.keys(record).length <= 5) {
            const data = valueOf(record, ["data", "result", "payload"]);
            if (data !== undefined) {
                current = data;
                continue;
            }
        }
        break;
    }
    return current;
}
function zenMarketCanonicalUrl(marketplace, itemCode, context = {}) {
    const params = new URLSearchParams({ itemCode });
    if (context.cs !== undefined)
        params.set("cs", String(context.cs));
    if (context.query)
        params.set("q", context.query);
    if (context.page)
        params.set("p", String(context.page));
    if (context.position)
        params.set("pos", String(context.position));
    return `https://zenmarket.jp/${ZENMARKET_PRODUCT_PATH[marketplace]}?${params.toString()}`;
}
function canonicalUrl(marketplace, itemCode) {
    return zenMarketCanonicalUrl(marketplace, itemCode);
}
function cleanMarkup(value) {
    return value
        .replace(/<[^>]+>/g, " ")
        .replaceAll("&amp;", "&")
        .replaceAll("&quot;", '"')
        .replaceAll("&#39;", "'")
        .replace(/\\u([0-9a-f]{4})/gi, (_, code) => String.fromCharCode(Number.parseInt(code, 16)))
        .replace(/\\n/g, " ")
        .replace(/\s+/g, " ")
        .trim();
}
function productPathMatches(marketplace, pathname) {
    return pathname.toLowerCase().endsWith(`/${ZENMARKET_PRODUCT_PATH[marketplace]}`);
}
/** Parse ZenMarket's normal search-page source and embedded product links. */
function parseZenMarketPageSource(source, marketplace, sourceUrl) {
    if (!source.trim() || isZenMarketChallengeSource(source))
        return [];
    const normalized = source
        .replaceAll("\\u002F", "/")
        .replaceAll("\\u0026", "&")
        .replaceAll("\\/", "/")
        .replaceAll("&amp;", "&")
        .replaceAll('\\"', '"');
    const output = new Map();
    let sourceQuery = "";
    let sourcePage = 1;
    try {
        const parsedSource = new URL(sourceUrl);
        sourceQuery = parsedSource.searchParams.get("q") || "";
        sourcePage = Math.max(1, Number(parsedSource.searchParams.get("p") || "1") || 1);
    }
    catch { /* fixture text may not include an absolute source URL */ }
    const escapedPath = ZENMARKET_PRODUCT_PATH[marketplace].replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
    const linkPattern = new RegExp(`(?:https?:\\/\\/(?:www\\.)?zenmarket\\.jp)?\\/(?:en\\/)?${escapedPath}\\?[^\\s"'<>\\)]+`, "gi");
    let position = 0;
    for (const match of normalized.matchAll(linkPattern)) {
        if (output.size >= 100)
            break;
        let parsed;
        try {
            parsed = new URL(match[0], "https://zenmarket.jp/");
        }
        catch {
            continue;
        }
        if (!productPathMatches(marketplace, parsed.pathname))
            continue;
        const itemCode = parsed.searchParams.get("itemCode") || parsed.searchParams.get("itemcode") || "";
        if (!itemCode)
            continue;
        position += 1;
        const index = match.index || 0;
        const context = normalized.slice(Math.max(0, index - 1800), Math.min(normalized.length, index + 3000));
        const title = cleanMarkup(context.match(/<(?:h2|h3|h4)[^>]*class=["'][^"']*(?:item-title|product-title|translate)[^"']*["'][^>]*>([\s\S]{3,500}?)<\/(?:h2|h3|h4)>/i)?.[1]
            || context.match(/(?:aria-label|title|alt)=["']([^"']{3,500})["']/i)?.[1]
            || context.match(/"(?:ClearTitle|ItemTitle|ProductTitle|TranslatedTitle|title|name)"\s*:\s*"([^"\n]{3,500})"/i)?.[1]
            || `${marketplace} listing ${itemCode}`);
        const imageUrl = (context.match(/<(?:img|source)[^>]*(?:data-original|data-src|src)=["'](https?:\/\/[^"']+)["']/i)?.[1]
            || context.match(/"(?:PreviewImageUrl|ImageUrl|imageUrl|ThumbnailUrl|thumbnail|image)"\s*:\s*"(https?:\/\/[^"\s]+)"/i)?.[1]
            || "").replaceAll("\\/", "/");
        const parsedPrice = priceFromControl(context);
        if (!title || /^(?:Mercari Japan|JDirectItems Auction|Rakuten|Rakuten Rakuma) listing\b/i.test(title))
            continue;
        if (!imageUrl || /(?:placeholder|no[-_]?image|logo|banner|sprite|favicon)/i.test(imageUrl))
            continue;
        if (!(parsedPrice.amount > 0))
            continue;
        const cs = Number(parsed.searchParams.get("cs") || "") || undefined;
        const page = Number(parsed.searchParams.get("p") || sourcePage) || sourcePage;
        const pos = Number(parsed.searchParams.get("pos") || position) || position;
        const query = parsed.searchParams.get("q") || sourceQuery;
        output.set(itemCode, {
            itemCode,
            title,
            url: zenMarketCanonicalUrl(marketplace, itemCode, { query, page, position: pos, cs }),
            imageUrl,
            price: parsedPrice.amount,
            currency: parsedPrice.currency || "JPY",
            description: cleanMarkup(context).slice(0, 900),
            storeName: marketplace,
        });
    }
    // Some ZenMarket responses serialize item records without anchors. Recover
    // those records and rebuild the normal product route for the selected store.
    for (const match of normalized.matchAll(/"(?:ItemCode|itemCode|item_code)"\s*:\s*"([^"\n]+)"/gi)) {
        if (output.size >= 100)
            break;
        const itemCode = match[1].replaceAll("\\/", "/").trim();
        if (!itemCode || output.has(itemCode))
            continue;
        position += 1;
        const index = match.index || 0;
        const context = normalized.slice(Math.max(0, index - 1200), Math.min(normalized.length, index + 2600));
        const title = cleanMarkup(context.match(/"(?:ClearTitle|ItemTitle|ProductTitle|TranslatedTitle|title|name)"\s*:\s*"([^"\n]{3,500})"/i)?.[1]
            || `${marketplace} listing ${itemCode}`);
        const imageUrl = (context.match(/"(?:PreviewImageUrl|ImageUrl|imageUrl|ThumbnailUrl|thumbnail|image)"\s*:\s*"(https?:\/\/[^"\s]+)"/i)?.[1]
            || "").replaceAll("\\/", "/");
        const parsedPrice = priceFromControl(context);
        if (!title || /^(?:Mercari Japan|JDirectItems Auction|Rakuten|Rakuten Rakuma) listing\b/i.test(title))
            continue;
        if (!imageUrl || /(?:placeholder|no[-_]?image|logo|banner|sprite|favicon)/i.test(imageUrl))
            continue;
        if (!(parsedPrice.amount > 0))
            continue;
        output.set(itemCode, {
            itemCode,
            title,
            url: zenMarketCanonicalUrl(marketplace, itemCode, { query: sourceQuery, page: sourcePage, position }),
            imageUrl,
            price: parsedPrice.amount,
            currency: parsedPrice.currency || "JPY",
            description: cleanMarkup(context).slice(0, 900),
            storeName: marketplace,
        });
    }
    return [...output.values()];
}
// Choose a real image from the same catalog record, not a neighboring product.
function catalogImage(record) {
    const fields = ["OriginalImageUrl", "LargeImageUrl", "PreviewImageUrl", "ImageUrl", "ImageURL", "ThumbnailUrl", "ItemImage", "Image", "Images", "ImageUrls", "Photos", "Pictures", "Thumbnails", "PhotoUrl", "ImagePath", "Thumbnail", "ImageData"];
    const resolve = (value, depth = 0) => {
        if (depth > 5 || value == null) return "";
        if (typeof value === "string") {
            const v = value.trim().replaceAll("&amp;", "&").replaceAll("\\/", "/");
            if (/^[\[{]/.test(v)) { try { return resolve(JSON.parse(v), depth + 1); } catch {} }
            if (!/^(?:https?:\/\/|\/\/|\/[^/])/.test(v) || /placeholder|no[-_]?image|logo|banner|sprite|favicon|avatar|blank\.|transparent\.|loading\./i.test(v)) return "";
            try { const u = new URL(v, "https://zenmarket.jp/"); return !u.username && !u.password && !u.port && /^https?:$/.test(u.protocol) ? u.href : ""; } catch { return ""; }
        }
        if (Array.isArray(value)) return value.slice(0,20).map(v => resolve(v,depth+1)).find(Boolean) || "";
        if (typeof value === "object") {
            for (const k of ["original", "large", "full", "originalUrl", "largeUrl", "url", "src", "imageUrl", "image_url", "path", "medium", "thumbnail", "small"]) {
                const result = resolve(valueOf(value,[k]),depth+1); if(result) return result;
            }
            for (const k of Object.keys(value).filter(k=>/^\d{2,4}$/.test(k)).sort((a,b)=>Number(b)-Number(a))) {const result=resolve(value[k],depth+1);if(result)return result;}
        }
        return "";
    };
    for (const field of fields) { const url=resolve(valueOf(record,[field])); if(url)return url; }
    return "";
}
function zenMarketCatalogRecords(value, marketplace) {
    const root = unwrapZenMarketPayload(value);
    const queue = [root];
    const seen = new Set();
    const output = new Map();
    let scanned = 0;
    while (queue.length && scanned < 10_000 && output.size < 120) {
        const current = queue.shift();
        scanned += 1;
        if (!current || typeof current !== "object")
            continue;
        if (seen.has(current))
            continue;
        seen.add(current);
        if (Array.isArray(current)) {
            queue.push(...current.slice(0, 2_000));
            continue;
        }
        const record = current;
        queue.push(...Object.values(record).slice(0, 400));
        const itemCode = textOf(record, ["ItemCode", "itemCode", "item_code", "ProductCode", "AuctionId", "id"]);
        const title = textOf(record, ["ClearTitle", "title", "ItemTitle", "ProductTitle", "TranslatedTitle", "Name"]);
        if (!itemCode || !title)
            continue;
        const priceControl = textOf(record, ["PriceTextControl", "priceTextControl", "PriceHtml"]);
        const parsedPrice = priceFromControl(priceControl);
        const numericPrice = Number.parseFloat(textOf(record, ["Price", "price", "CurrentPrice", "priceValue"]).replace(/[^\d.]/g, ""));
        const price = Number.isFinite(numericPrice) && numericPrice > 0 ? numericPrice : parsedPrice.amount;
        const currency = textOf(record, ["Currency", "currency", "CurrencyCode"]) || parsedPrice.currency || "JPY";
        const imageUrl = catalogImage(record);
        if (!price || !imageUrl || /(?:placeholder|no[-_]?image|logo|banner|sprite|favicon)/i.test(imageUrl))
            continue;
        if (/there was an error processing|exceptiontype|stacktrace/i.test(title))
            continue;
        const explicitUrl = textOf(record, ["Url", "url", "ItemUrl", "ProductUrl", "DetailUrl", "href"]);
        let context = {};
        if (explicitUrl) {
            try {
                const parsed = new URL(explicitUrl, "https://zenmarket.jp/");
                context = {
                    query: parsed.searchParams.get("q") || undefined,
                    page: Number(parsed.searchParams.get("p") || "") || undefined,
                    position: Number(parsed.searchParams.get("pos") || "") || undefined,
                    cs: Number(parsed.searchParams.get("cs") || "") || undefined,
                };
            }
            catch { /* rebuild without optional context */ }
        }
        output.set(itemCode, {
            ...record,
            itemCode,
            title,
            url: zenMarketCanonicalUrl(marketplace, itemCode, context),
            imageUrl,
            price,
            currency,
            description: textOf(record, ["Description", "ItemDescription", "StoreName"]) || `${marketplace} listing ${itemCode}`,
            storeId: textOf(record, ["StoreId", "storeId"]),
            storeName: textOf(record, ["StoreName", "storeName"]) || marketplace,
        });
    }
    return [...output.values()];
}
function officialStoreImage(context) {
    const values = [
        ...context.matchAll(/(?:src|data-src|data-original|content)=["'](https?:\/\/[^"'<>\s]+)["']/gi),
        ...context.matchAll(/"(?:image|imageUrl|thumbnail|thumbnailUrl|photo|photoUrl)"\s*:\s*"(https?:\\?\/\\?\/[^"\s]+)"/gi),
    ].map((match) => String(match[1] || "").replaceAll("\\/", "/").replaceAll("&amp;", "&"));
    return values.find((value) => !/(?:placeholder|no[-_]?image|logo|banner|sprite|favicon|avatar|icon)/i.test(value)) || "";
}
function officialStoreTitle(context) {
    const candidates = [
        context.match(/<(?:h1|h2|h3|h4)[^>]*>([\s\S]{3,500}?)<\/(?:h1|h2|h3|h4)>/i)?.[1],
        context.match(/(?:aria-label|title|alt)=["']([^"']{3,500})["']/i)?.[1],
        context.match(/"(?:name|title|itemName|item_name|productName|product_name)"\s*:\s*"([^"\n]{3,500})"/i)?.[1],
    ].map((value) => cleanMarkup(String(value || ""))).filter(Boolean);
    return candidates.find((value) => !/^(?:search|shop|mercari|rakuten|rakuma|yahoo|auction|image|product)$/i.test(value)) || "";
}
function directItemCandidates(source, marketplace) {
    const normalized = source.replaceAll("\\u002F", "/").replaceAll("\\/", "/").replaceAll("&amp;", "&");
    const patterns = marketplace === "Mercari Japan"
        ? [{ pattern: /https?:\/\/(?:jp\.)?mercari\.com\/(?:[a-z]{2}\/)?item\/(m[0-9a-z]+)/gi, code: (match) => match[1] }]
        : marketplace === "JDirectItems Auction"
            ? [{ pattern: /https?:\/\/(?:page\.)?auctions\.yahoo\.co\.jp\/jp\/auction\/([a-z0-9]+)/gi, code: (match) => match[1] }]
            : marketplace === "Rakuten"
                ? [{ pattern: /https?:\/\/item\.rakuten\.co\.jp\/([^/?#\s]+)\/([^/?#\s]+)/gi, code: (match) => `${match[1]}:${match[2]}` }]
                : [
                    { pattern: /https?:\/\/item\.fril\.jp\/([a-z0-9]+)/gi, code: (match) => match[1] },
                    { pattern: /https?:\/\/(?:www\.)?fril\.jp\/shop\/[^/?#\s]+\/item\/([a-z0-9]+)/gi, code: (match) => match[1] },
                ];
    const output = [];
    for (const entry of patterns) {
        for (const match of normalized.matchAll(entry.pattern)) {
            const itemCode = entry.code(match).trim();
            if (!itemCode)
                continue;
            output.push({ rawUrl: match[0], itemCode, index: match.index || 0 });
            if (output.length >= 120)
                return { normalized, output };
        }
    }
    return { normalized, output };
}
/**
 * Parse official Mercari JP, Yahoo Auctions, Rakuten, or Rakuma search source,
 * then rebuild the corresponding normal ZenMarket product URL.
 */
function parseOfficialStorePageSource(source, marketplace, sourceUrl) {
    if (!source.trim() || isZenMarketChallengeSource(source))
        return [];
    const { normalized, output: candidates } = directItemCandidates(source, marketplace);
    const records = new Map();
    let position = 0;
    let query = "";
    let page = 1;
    try {
        const parsed = new URL(sourceUrl);
        query = parsed.searchParams.get("q") || parsed.searchParams.get("keyword") || parsed.searchParams.get("query") || "";
        page = Math.max(1, Number(parsed.searchParams.get("p") || parsed.searchParams.get("page") || "1") || 1);
    }
    catch { /* fixture source URL */ }
    for (const candidate of candidates) {
        if (records.has(candidate.itemCode))
            continue;
        position += 1;
        const context = normalized.slice(Math.max(0, candidate.index - 2200), Math.min(normalized.length, candidate.index + 3800));
        const title = officialStoreTitle(context);
        const imageUrl = officialStoreImage(context);
        const parsedPrice = priceFromControl(context);
        if (!title || !imageUrl || !(parsedPrice.amount > 0))
            continue;
        records.set(candidate.itemCode, {
            itemCode: candidate.itemCode,
            title,
            url: zenMarketCanonicalUrl(marketplace, candidate.itemCode, { query, page, position }),
            sourceUrl: candidate.rawUrl,
            imageUrl,
            price: parsedPrice.amount,
            currency: parsedPrice.currency || "JPY",
            description: cleanMarkup(context).slice(0, 900),
            storeName: marketplace,
        });
    }
    return [...records.values()];
}
/** True only when a ZenMarket payload contains at least one complete product. */
function zenMarketPayloadHasItems(value, marketplace) {
    return zenMarketCatalogRecords(value, marketplace).length > 0;
}

},
"_shared/resale-marketplace-v32/lib/marketplace-source-parsers.js": (exports, __load) => {
"use strict";
Object.defineProperty(exports, "__esModule", { value: true });
exports.GRAILED_PUBLIC_CONFIG_FALLBACK = void 0;
exports.parseDepopProductPageSource = parseDepopProductPageSource;
exports.isDepopListingImageUrl = isDepopListingImageUrl;
exports.parseDepopSearchState = parseDepopSearchState;
exports.parseDepopSearchPageSource = parseDepopSearchPageSource;
exports.parseDepopReaderMarkdown = parseDepopReaderMarkdown;
exports.parseGrailedPublicConfig = parseGrailedPublicConfig;
exports.isGrailedListingImageUrl = isGrailedListingImageUrl;
exports.isGrailedListingRecord = isGrailedListingRecord;
exports.parseGrailedProductPageSource = parseGrailedProductPageSource;
exports.grailedHitToRecord = grailedHitToRecord;
function htmlEntityText(value) {
    return cleanText(value)
        .replaceAll("&#36;", "$")
        .replaceAll("&pound;", "£")
        .replaceAll("&yen;", "¥");
}
/** Parse one normal Depop /products/ page or its readable page-source form. */
function parseDepopProductPageSource(source, pageUrl) {
    const url = canonicalDepopUrl(pageUrl.replace(/^view-source:/i, ""));
    if (!url)
        return null;
    const normalized = source.replace(/\r\n?/g, "\n")
        .replaceAll("\u002F", "/")
        .replaceAll("\u0026", "&")
        .replaceAll("\/", "/")
        .replaceAll("&amp;", "&");
    const meta = (property) => normalized.match(new RegExp(`<meta[^>]+(?:property|name)=["']${property.replace(/[.*+?^${}()|[\]\\]/g, "\\$&")}["'][^>]+content=["']([^"']+)["']`, "i"))?.[1]
        || normalized.match(new RegExp(`<meta[^>]+content=["']([^"']+)["'][^>]+(?:property|name)=["']${property.replace(/[.*+?^${}()|[\]\\]/g, "\\$&")}["']`, "i"))?.[1] || "";
    const title = htmlEntityText(meta("og:title")
        || meta("twitter:title")
        || normalized.match(/^#\s+([^\n]{3,400})/m)?.[1]
        || normalized.match(/"(?:display_?title|product_?name|item_?name|title)"\s*:\s*"([^"\n]{3,400})"/i)?.[1]
        || "Depop listing").replace(/\s*[|·-]\s*Depop\s*$/i, "").trim();
    const image = bestDepopImage(normalized)
        || meta("og:image").replaceAll("&amp;", "&")
        || meta("twitter:image").replaceAll("&amp;", "&");
    const priceValues = [
        meta("product:price:amount"),
        ...[...normalized.matchAll(/(?:US\$|\$)\s*([\d,.]+)/gi)].map((match) => match[1]),
    ].map((value) => Number.parseFloat(String(value).replaceAll(",", "")))
        .filter((value) => Number.isFinite(value) && value > 0);
    const price = priceValues[0] || priceValues.at(-1) || 0;
    const size = htmlEntityText(normalized.match(/(?:^|\n)\s*Size\s+([^\n•]{1,40})/i)?.[1]
        || normalized.match(/"(?:display_?size|size_name|size)"\s*:\s*"([^"\n]{1,80})"/i)?.[1]
        || "Unknown");
    const condition = htmlEntityText(normalized.match(/(?:^|\n)\s*(Excellent|Good|Fair|Brand new|Like new|Used)[^\n•]{0,40}condition/i)?.[0]
        || normalized.match(/"condition"\s*:\s*"([^"\n]{2,100})"/i)?.[1]
        || "Check listing");
    const brand = htmlEntityText(normalized.match(/"(?:brand_name|brandName|brand)"\s*:\s*"([^"\n]{2,120})"/i)?.[1]
        || normalized.match(/(?:condition\s*\n?\s*•?\s*)([A-Z][^\n]{1,100})/i)?.[1]
        || "Unspecified");
    const seller = htmlEntityText(normalized.match(/item listed by\s+([^\]\n<]{2,100})/i)?.[1]
        || normalized.match(/(?:^|\n)(@[a-z0-9_.-]{2,60}|_[a-z0-9_.-]{2,60})\s*(?:\n|$)/im)?.[1]
        || normalized.match(/"(?:username|seller_username|sellerName)"\s*:\s*"([^"\n]{2,100})"/i)?.[1]
        || "");
    const description = htmlEntityText(meta("og:description")
        || meta("description")
        || normalized.match(/(?:Buyer Protection[^\n]*\n+[-*\s]*)([\s\S]{20,1600}?)(?:\n[-*\s]*Visit shop|\n## More from this seller)/i)?.[1]
        || normalized).slice(0, 1200);
    if (!isDepopListingImageUrl(image) || price <= 0
        || !title || /^(?:depop|depop listing|marketplace listing|untitled listing)$/i.test(title))
        return null;
    return {
        url,
        title: title || "Depop listing",
        brand: brand || "Unspecified",
        size: size || "Unknown",
        price,
        currency: "USD",
        image,
        description: [description, seller ? `Seller ${seller}.` : ""].filter(Boolean).join(" "),
        condition: condition || "Check listing",
        seller,
    };
}
exports.GRAILED_PUBLIC_CONFIG_FALLBACK = {
    appId: "MNRWEFSS2Q",
    apiKey: "c89dbaddf15fe70e1941a109bf7c2a3d",
    activeIndex: "Listing_by_listing_quality_production",
    soldIndex: "Listing_sold_production",
};
function cleanText(value) {
    return value
        .replace(/<[^>]+>/g, " ")
        .replace(/!\[[^\]]*\]\([^)]*\)/g, " ")
        .replace(/\[([^\]]+)\]\([^)]*\)/g, "$1")
        .replaceAll("&amp;", "&")
        .replaceAll("&quot;", '"')
        .replaceAll("&#x27;", "'")
        .replace(/\\([*_`#[\]()])/g, "$1")
        .replace(/\s+/g, " ")
        .trim();
}
function isDepopProductSlug(slug) {
    const normalized = slug.trim().toLowerCase();
    return normalized.length >= 10
        && normalized.includes("-")
        && /-[a-z0-9]{4,12}$/.test(normalized)
        && !/^(?:create|login|signup|search)$/.test(normalized);
}
function isDepopListingImageUrl(value) {
    try {
        const parsed = new URL(value);
        return parsed.protocol === "https:"
            && parsed.hostname.toLowerCase() === "media-photos.depop.com"
            && !/(?:placeholder|fallback|loading|logo|favicon|avatar|badge|qr[-_]?code)/i.test(parsed.pathname);
    }
    catch {
        return false;
    }
}
function canonicalDepopUrl(value) {
    try {
        const parsed = new URL(value, "https://www.depop.com/");
        if (!/(^|\.)depop\.com$/i.test(parsed.hostname))
            return "";
        const slug = parsed.pathname.match(/^\/products\/([^/]+)\/?$/i)?.[1] || "";
        if (!isDepopProductSlug(slug))
            return "";
        parsed.search = "";
        parsed.hash = "";
        if (!parsed.pathname.endsWith("/"))
            parsed.pathname += "/";
        return parsed.toString();
    }
    catch {
        return "";
    }
}
function bestDepopImage(block) {
    const values = [...block.matchAll(/https:\/\/media-photos\.depop\.com\/[^)\s"'<>]+/gi)]
        .map((match) => match[0].replaceAll("&amp;", "&"));
    const unique = [...new Set(values)];
    unique.sort((a, b) => {
        const score = (value) => /\/P0\.(?:jpe?g|png|webp)(?:$|\?)/i.test(value) ? 3
            : /\/P10\.(?:jpe?g|png|webp)(?:$|\?)/i.test(value) ? 2 : 1;
        return score(b) - score(a);
    });
    return unique[0] || "";
}
function lastItemMarker(source, beforeIndex) {
    const start = Math.max(0, beforeIndex - 12_000);
    const segment = source.slice(start, beforeIndex);
    const marker = /(?:^|\n)\s*\d+\.\s+/g;
    let match;
    let found = start;
    while ((match = marker.exec(segment)))
        found = start + match.index;
    return found;
}
function nextItemMarker(source, afterIndex) {
    const segment = source.slice(afterIndex, Math.min(source.length, afterIndex + 12_000));
    const match = segment.match(/\n\s*\d+\.\s+/);
    return match?.index === undefined ? Math.min(source.length, afterIndex + 4_000) : afterIndex + match.index;
}
function depopSize(lines) {
    const sizePattern = /^(?:XXXS|XXS|XS|S|M|L|XL|XXL|XXXL|ONE SIZE|OS|O\/S|\d{1,3}(?:\.5)?(?:\s*(?:US|UK|EU))?)$/i;
    return lines.find((line) => sizePattern.test(line)) || "Unknown";
}
/** Public search payload, including React's serialized infinite-query state. */
function parseDepopSearchState(source) {
    const roots = [];
    try {
        roots.push(JSON.parse(source));
    }
    catch { /* HTML */ }
    const flight = [];
    for (const match of source.matchAll(/self\.__next_f\.push\(\[1,\s*("(?:\\.|[^"\\])*")\s*\]\)/g)) {
        try {
            flight.push(JSON.parse(match[1]));
        }
        catch { /* incomplete chunk */ }
    }
    for (const line of flight.join("").split("\n")) {
        const colon = line.indexOf(":");
        if (colon < 0 || !line.includes('"page_info"'))
            continue;
        try {
            roots.push(JSON.parse(line.slice(colon + 1)));
        }
        catch { /* non-JSON flight frame */ }
    }
    const records = new Map();
    let hasMore;
    let nextCursor;
    let totalResults;
    const queue = [...roots];
    for (let i = 0; i < queue.length && i < 30000; i++) {
        const node = queue[i];
        if (!node || typeof node !== "object")
            continue;
        if (Array.isArray(node)) {
            queue.push(...node);
            continue;
        }
        const obj = node;
        const info = obj.page_info || obj.meta;
        const items = obj.objects || obj.products;
        if (info && Array.isArray(items) && (typeof info.has_more === "boolean" || typeof info.hasMore === "boolean")) {
            hasMore = info.has_more ?? info.hasMore;
            nextCursor = typeof (info.last ?? info.cursor) === "string" ? info.last ?? info.cursor : undefined;
            const total = Number(obj.meta?.total_count);
            if (Number.isFinite(total))
                totalResults = total;
            for (const product of items) {
                if (!product || typeof product !== "object")
                    continue;
                if (product.active_status && product.active_status !== "active")
                    continue;
                if (product.status && product.status !== "STATUS_ONSALE")
                    continue;
                const url = canonicalDepopUrl(`/products/${String(product.slug || "")}/`);
                const pricing = product.pricing;
                const headline = pricing?.display_price?.headline_price;
                const amount = Number(headline?.amount ?? pricing?.current_price?.price_breakdown?.price?.amount);
                const currency = headline?.currency ?? pricing?.currency;
                const image = product.preview?.formats?.P0?.url ?? product.pictures?.[0]?.formats?.P0?.url ?? "";
                const description = String(product.description || "");
                const title = cleanText(description.split(/\r?\n/).find(line => line.trim()) || String(product.title || "")).slice(0, 320);
                const category = String(product.attributes?.product_type || product.category_name || "").replace(/_/g, " ");
                if (!url || !title || currency !== "USD" || !Number.isFinite(amount) || amount <= 0 || !isDepopListingImageUrl(image))
                    continue;
                records.set(url, { url, title, brand: cleanText(String(product.brand_name || "Unspecified")), size: String(product.sizes?.[0]?.name || product.sizes?.[0]?.variant || "Unknown"), price: amount, currency: "USD", image, description: cleanText(description).slice(0, 1200), condition: String(product.attributes?.condition || "Check listing").replace(/_/g, " "), category });
            }
            continue;
        }
        queue.push(...Object.values(obj));
    }
    return { records: [...records.values()], hasMore, nextCursor, totalResults };
}
/** Parse the server-rendered cards on a normal Depop /search/ page. */
function parseDepopSearchPageSource(source, pageUrl = "https://www.depop.com/search/") {
    const text = source.replace(/\r\n?/g, "\n")
        .replaceAll("\u002F", "/")
        .replaceAll("\u0026", "&")
        .replaceAll("\/", "/")
        .replaceAll("&amp;", "&");
    const output = new Map();
    const linkPattern = /<a\b[^>]*href=["']([^"']*\/products\/[a-z0-9_-]+\/?(?:\?[^"']*)?)["'][^>]*>/gi;
    for (const match of text.matchAll(linkPattern)) {
        const url = canonicalDepopUrl(new URL(match[1], pageUrl).toString());
        if (!url || output.has(url))
            continue;
        const index = match.index || 0;
        const liStart = text.lastIndexOf("<li", index);
        const cardStart = liStart >= 0 && index - liStart < 12_000 ? liStart : Math.max(0, index - 2_000);
        const liEnd = text.indexOf("</li>", index);
        const cardEnd = liEnd >= 0 && liEnd - index < 30_000 ? liEnd + 5 : Math.min(text.length, index + 12_000);
        const block = text.slice(cardStart, cardEnd);
        const anchorTag = match[0];
        const title = cleanText(anchorTag.match(/aria-label=["']([^"']{3,320})["']/i)?.[1]
            || anchorTag.match(/title=["']([^"']{3,320})["']/i)?.[1]
            || block.match(/<img\b[^>]*alt=["']([^"']{3,320})["']/i)?.[1]
            || "Depop listing");
        const image = bestDepopImage(block);
        const prices = [...block.matchAll(/(?:USD|US\$|\$)\s*([\d,.]+)/gi)]
            .map((priceMatch) => Number.parseFloat(priceMatch[1].replaceAll(",", "")))
            .filter((value) => Number.isFinite(value) && value > 0);
        const price = /data-product-card-price/.test(block) ? prices[0] || 0 : prices.at(-1) || 0;
        const brand = cleanText(block.match(/class=["'][^"']*brandName[^"']*["'][^>]*>([^<]{1,120})</i)?.[1] || "Unspecified");
        const size = cleanText(block.match(/class=["'][^"']*sizeAttributeText[^"']*["'][^>]*>([^<]{1,80})</i)?.[1] || "Unknown");
        if (!isDepopListingImageUrl(image) || price <= 0
            || !title || /^(?:depop|depop listing|marketplace listing|untitled listing)$/i.test(title))
            continue;
        output.set(url, {
            url,
            title,
            brand: brand || "Unspecified",
            size: size || "Unknown",
            price,
            currency: "USD",
            image,
            description: cleanText(block).slice(0, 900),
        });
        if (output.size >= 40)
            break;
    }
    return [...output.values()];
}
/** Parse Depop cards from readable Markdown, serialized React text, or plain page-source links. */
function parseDepopReaderMarkdown(source) {
    const text = source.replace(/\r\n?/g, "\n")
        .replaceAll("\\u002F", "/")
        .replaceAll("\\u0026", "&")
        .replaceAll("\\/", "/")
        .replaceAll("&amp;", "&");
    const output = new Map();
    const candidates = [
        ...text.matchAll(/https?:\/\/(?:www\.)?depop\.com\/products\/[a-z0-9_-]+\/?(?:\?[^)\s"'<>]*)?/gi),
        ...text.matchAll(/(?<![a-z0-9])\/products\/[a-z0-9_-]+\/?/gi),
    ].sort((a, b) => (a.index || 0) - (b.index || 0));
    for (const match of candidates) {
        const rawUrl = match[0];
        const url = canonicalDepopUrl(rawUrl);
        if (!url || output.has(url) || /\/products\/create\//i.test(url))
            continue;
        const matchIndex = match.index || 0;
        const markerStart = lastItemMarker(text, matchIndex);
        const markerEnd = nextItemMarker(text, matchIndex + match[0].length);
        const hasNearbyMarker = markerStart > 0 || /(?:^|\n)\s*\d+\.\s+/.test(text.slice(0, Math.min(text.length, matchIndex + 1)));
        const start = hasNearbyMarker ? markerStart : Math.max(0, matchIndex - 2_000);
        const end = hasNearbyMarker ? markerEnd : Math.min(text.length, matchIndex + 3_500);
        const block = text.slice(start, end);
        const image = bestDepopImage(block);
        const markdownLabel = block.match(new RegExp(`\\[([^\\]]{3,320})\\]\\([^)]*${url.split('/products/')[1].replace(/[.*+?^${}()|[\\]\\]/g, "\\$&").replace(/\/$/, "")}`, "i"))?.[1] || "";
        const title = cleanText(block.match(/!\[(?:Image\s+\d+:\s*)?([^\]]{3,320})\]\(https:\/\/media-photos\.depop\.com\//i)?.[1]
            || block.match(/!\[([^\]]{3,320})\]\(https:\/\/media-photos\.depop\.com\//i)?.[1]
            || block.match(/"(?:display_?title|product_?name|item_?name|title|name)"\s*:\s*"([^"\n]{3,320})"/i)?.[1]
            || block.match(/(?:aria-label|title|alt)\s*=\s*["']([^"']{3,320})["']/i)?.[1]
            || markdownLabel
            || "Depop listing");
        const afterLink = block.slice(Math.max(0, block.indexOf(rawUrl) + rawUrl.length));
        const lines = afterLink.split(/\n+/).map(cleanText).filter(Boolean);
        const prices = [...block.matchAll(/(?:US\$|\$)\s*([\d,.]+)/gi)]
            .map((priceMatch) => Number.parseFloat(priceMatch[1].replaceAll(",", "")))
            .filter((value) => Number.isFinite(value) && value > 0);
        const price = prices.at(-1) || 0;
        const size = depopSize(lines);
        const brandCandidate = lines.find((line) => !/^(?:US\$|\$|\d+[,.]?\d*)/.test(line)
            && line !== size && line.length <= 80
            && !/^(?:Loading|Filter|Sort|Feedback|Buy now|Make offer|Add to bag)$/i.test(line)) || "Unspecified";
        const brand = brandCandidate.replace(/^[)\]}>.,;:\-–—\s]+/, "").trim() || "Unspecified";
        const description = cleanText(block).slice(0, 900);
        output.set(url, {
            url,
            title: title || "Depop listing",
            brand,
            size,
            price,
            currency: "USD",
            image,
            description,
        });
    }
    return [...output.values()];
}
function firstMatch(source, patterns) {
    for (const pattern of patterns) {
        const value = source.match(pattern)?.[1]?.trim();
        if (value)
            return value;
    }
    return "";
}
/** Read Grailed's public Algolia configuration from its official page source. */
function parseGrailedPublicConfig(source) {
    const appId = firstMatch(source, [
        /"app_id"\s*:\s*"([A-Z0-9]+)"/i,
        /"appId"\s*:\s*"([A-Z0-9]+)"/i,
    ]);
    const apiKey = firstMatch(source, [
        /"public_search_key"\s*:\s*"([a-z0-9]+)"/i,
        /"publicSearchKey"\s*:\s*"([a-z0-9]+)"/i,
        /"public_query_key"\s*:\s*"([a-z0-9]+)"/i,
        /"publicQueryKey"\s*:\s*"([a-z0-9]+)"/i,
    ]);
    if (!appId || !apiKey)
        return null;
    const activeIndex = /"value"\s*:\s*"Listing_by_listing_quality_production"/i.test(source)
        ? "Listing_by_listing_quality_production"
        : /"value"\s*:\s*"Listing_by_heat_recency_production"/i.test(source)
            ? "Listing_by_heat_recency_production"
            : /"value"\s*:\s*"Listing_production"/i.test(source)
                ? "Listing_production"
                : exports.GRAILED_PUBLIC_CONFIG_FALLBACK.activeIndex;
    const soldIndex = /"value"\s*:\s*"Listing_sold_production"/i.test(source)
        ? "Listing_sold_production" : exports.GRAILED_PUBLIC_CONFIG_FALLBACK.soldIndex;
    return { appId, apiKey, activeIndex, soldIndex };
}
function valueText(value) {
    return typeof value === "string" ? value.trim()
        : typeof value === "number" && Number.isFinite(value) ? String(value) : "";
}
function valueNumber(value) {
    const parsed = Number.parseFloat(String(value ?? "").replace(/[^\d.]/g, ""));
    return Number.isFinite(parsed) && parsed > 0 ? parsed : 0;
}
function nestedRecord(value) {
    return value && typeof value === "object" && !Array.isArray(value)
        ? value : undefined;
}
function grailedCanonicalUrl(value, fallback = "") {
    try {
        const parsed = new URL(value || fallback, fallback || "https://www.grailed.com/");
        if (parsed.protocol !== "https:" || !/(^|\.)grailed\.com$/i.test(parsed.hostname))
            return "";
        if (!/^\/listings\/\d+(?:-[^/?#]+)?\/?$/i.test(parsed.pathname))
            return "";
        parsed.search = "";
        parsed.hash = "";
        return parsed.toString();
    }
    catch {
        return "";
    }
}
/** True only for a first-party Grailed listing photo, never measurement/site artwork. */
function isGrailedListingImageUrl(value) {
    try {
        const parsed = new URL(value, "https://www.grailed.com/");
        if (parsed.protocol !== "https:")
            return false;
        const host = parsed.hostname.toLowerCase();
        const path = parsed.pathname.toLowerCase();
        const allowedHost = [
            "media-assets.grailed.com", "media.grailed.com", "cdn-images.grailed.com",
            "images.grailed.com", "process.fs.grailed.com",
        ].some((domain) => host === domain || host.endsWith(`.${domain}`));
        if (!allowedHost)
            return false;
        if (/(?:measurement(?:-type)?|size[-_ ]?chart|how-to-measure|placeholder|default|fallback|loading|empty|logo|favicon|avatar|badge|misc)/i.test(path)) {
            return false;
        }
        // Current first-party listing photos use /prd/listing/<listing id>/<asset id>.
        // Older hosts are accepted only when their path still contains /listing/.
        return /\/prd\/listing\/(?:\d+|temp)\/[a-z0-9_-]+/i.test(path)
            || /\/listing\/\d+\/[a-z0-9_-]+/i.test(path);
    }
    catch {
        return false;
    }
}
function firstGrailedListingImage(value, depth = 0) {
    if (depth > 6 || value === null || value === undefined)
        return "";
    if (typeof value === "string") {
        const text = value.trim().replaceAll("&amp;", "&");
        return isGrailedListingImageUrl(text) ? text : "";
    }
    if (Array.isArray(value)) {
        for (const item of value) {
            const found = firstGrailedListingImage(item, depth + 1);
            if (found)
                return found;
        }
        return "";
    }
    if (typeof value !== "object")
        return "";
    const record = value;
    for (const key of [
        "original_url", "originalUrl", "large_url", "largeUrl", "retina_url", "retinaUrl",
        "url", "src", "image_url", "imageUrl", "secure_url", "secureUrl", "large", "original",
    ]) {
        const found = firstGrailedListingImage(record[key], depth + 1);
        if (found)
            return found;
    }
    for (const key of Object.keys(record)) {
        if (!/(?:photo|image|cover|picture|thumbnail)/i.test(key))
            continue;
        const found = firstGrailedListingImage(record[key], depth + 1);
        if (found)
            return found;
    }
    return "";
}
function grailedRecordUrl(record) {
    return valueText(record.url) || valueText(record.web_url) || valueText(record.webUrl)
        || valueText(record.pretty_path) || valueText(record.prettyPath) || valueText(record.path);
}
function grailedTitle(record) {
    return valueText(record.title) || valueText(record.display_title) || valueText(record.displayTitle)
        || valueText(record.name);
}
function grailedPrice(record) {
    return valueNumber(record.sold_price) || valueNumber(record.soldPrice)
        || valueNumber(record.price) || valueNumber(record.current_price)
        || valueNumber(record.currentPrice) || valueNumber(record.listing_price);
}
/** Guard used by generic JSON walking so config/measurement objects cannot become cards. */
function isGrailedListingRecord(record) {
    const image = firstGrailedListingImage(record.image_url) || firstGrailedListingImage(record.image)
        || firstGrailedListingImage(record.cover_photo) || firstGrailedListingImage(record.coverPhoto)
        || firstGrailedListingImage(record.photos) || firstGrailedListingImage(record.images);
    if (!image)
        return false;
    const serialized = JSON.stringify(record).slice(0, 80_000);
    if (/measurement(?:Type|_type|-type)|buyerDescription|buyer_description|sellerDescription|seller_description/i.test(serialized)
        && !/(?:prettyPath|pretty_path|\/listings\/\d+)/i.test(serialized))
        return false;
    const title = grailedTitle(record);
    if (!title || title.length < 3 || /^(?:chest|length|shoulders|sleeve length|waist|rise|inseam|hem|knee|chain length)$/i.test(title)) {
        return false;
    }
    const explicitUrl = grailedRecordUrl(record);
    if (explicitUrl && grailedCanonicalUrl(explicitUrl, "https://www.grailed.com/"))
        return true;
    const id = valueText(record.id) || valueText(record.objectID);
    if (!/^\d+$/.test(id))
        return false;
    const strongSignals = [
        grailedPrice(record) > 0,
        Boolean(record.designers || record.designer_names || record.designerNames || record.brand),
        Boolean(record.category || record.category_path || record.categoryPath || record.subcategory),
        Boolean(record.created_at || record.createdAt || record.trueCreatedAt || record.sold_at || record.soldAt),
        Boolean(record.slug || record.pretty_size || record.prettySize || record.display_size),
    ].filter(Boolean).length;
    return strongSignals >= 2;
}
function grailedBrand(record) {
    if (typeof record.designerNames === "string")
        return record.designerNames.trim();
    if (typeof record.designer_names === "string")
        return record.designer_names.trim();
    if (Array.isArray(record.designers)) {
        return record.designers.map((value) => valueText(nestedRecord(value)?.name) || valueText(value))
            .filter(Boolean).join(" × ");
    }
    return valueText(record.brand) || valueText(nestedRecord(record.designer)?.name);
}
function grailedShipping(record) {
    const direct = valueNumber(record.shipping_price) || valueNumber(record.shippingPrice)
        || valueNumber(record.soldShippingPrice);
    if (direct)
        return direct;
    const shipping = nestedRecord(record.shipping);
    if (!shipping)
        return 0;
    const us = nestedRecord(shipping.us);
    return valueNumber(us?.amount);
}
function grailedCondition(record, sold) {
    if (sold)
        return "Sold";
    const raw = valueText(record.condition) || valueText(record.condition_name) || valueText(record.conditionName);
    if (!raw)
        return "Check listing";
    return raw.replaceAll("_", " ").replace(/\b\w/g, (letter) => letter.toUpperCase());
}
/** Parse a normal Grailed product page from __NEXT_DATA__ or Product JSON-LD. */
function parseGrailedProductPageSource(source, pageUrl) {
    const normalized = source.replace(/\r\n?/g, "\n")
        .replaceAll("\\u002F", "/").replaceAll("\\/", "/").replaceAll("&amp;", "&");
    const canonicalFromPage = grailedCanonicalUrl(pageUrl.replace(/^view-source:/i, ""));
    let listing;
    const nextMatch = normalized.match(/<script\b[^>]*id=["']__NEXT_DATA__["'][^>]*>([\s\S]*?)<\/script>/i);
    if (nextMatch?.[1]) {
        try {
            const payload = JSON.parse(nextMatch[1].trim());
            const props = nestedRecord(payload.props);
            const pageProps = nestedRecord(props?.pageProps);
            listing = nestedRecord(pageProps?.listing);
        }
        catch {
            // Fall through to JSON-LD/meta extraction.
        }
    }
    if (listing && isGrailedListingRecord(listing)) {
        const id = valueText(listing.id);
        const slug = valueText(listing.slug);
        const prettyPath = valueText(listing.prettyPath) || valueText(listing.pretty_path);
        const rawUrl = prettyPath || (id ? `/listings/${id}${slug ? `-${slug}` : ""}` : canonicalFromPage);
        const url = grailedCanonicalUrl(rawUrl, canonicalFromPage || "https://www.grailed.com/");
        const sold = listing.sold === true || Boolean(valueText(listing.soldAt) || valueText(listing.sold_at));
        const image = firstGrailedListingImage(listing.photos) || firstGrailedListingImage(listing.coverPhoto)
            || firstGrailedListingImage(listing.cover_photo) || firstGrailedListingImage(listing.image);
        const price = sold
            ? valueNumber(listing.soldPrice) || valueNumber(listing.sold_price) || valueNumber(listing.price)
            : valueNumber(listing.price);
        if (url && image && price > 0) {
            return {
                ...listing,
                url,
                title: grailedTitle(listing),
                brand: grailedBrand(listing) || "Unspecified",
                price,
                currency: "USD",
                image,
                size: valueText(listing.prettySize) || valueText(listing.pretty_size)
                    || valueText(listing.displaySize) || valueText(listing.size),
                condition: grailedCondition(listing, sold),
                shipping: grailedShipping(listing),
                description: valueText(listing.description) || "Grailed product listing.",
            };
        }
    }
    for (const match of normalized.matchAll(/<script\b[^>]*type=["']application\/ld\+json["'][^>]*>([\s\S]*?)<\/script>/gi)) {
        try {
            const payload = JSON.parse(match[1].trim());
            const type = valueText(payload["@type"]);
            if (!/Product/i.test(type))
                continue;
            const offers = nestedRecord(payload.offers);
            const brand = nestedRecord(payload.brand);
            const url = grailedCanonicalUrl(valueText(offers?.url) || valueText(payload.url), canonicalFromPage);
            const image = firstGrailedListingImage(payload.image);
            const price = valueNumber(offers?.price);
            const title = valueText(payload.name);
            if (!url || !image || !price || !title)
                continue;
            const sold = /OutOfStock/i.test(valueText(offers?.availability));
            return {
                url,
                title,
                brand: valueText(brand?.name) || "Unspecified",
                price,
                currency: valueText(offers?.priceCurrency) || "USD",
                image,
                size: "Unknown",
                condition: sold ? "Sold" : "Check listing",
                shipping: 0,
                description: valueText(payload.description) || "Grailed product listing.",
            };
        }
        catch {
            // Ignore malformed JSON-LD blocks.
        }
    }
    return null;
}
/** Convert one Grailed Algolia hit into a strict product-listing record. */
function grailedHitToRecord(hit, mode) {
    if (!isGrailedListingRecord(hit))
        return null;
    const id = valueText(hit.id) || valueText(hit.objectID);
    const slug = valueText(hit.slug);
    const prettyPath = valueText(hit.pretty_path) || valueText(hit.prettyPath);
    const rawUrl = grailedRecordUrl(hit) || prettyPath
        || (id ? `/listings/${id}${slug ? `-${slug.replace(new RegExp(`^${id}-?`), "")}` : ""}` : "");
    const url = grailedCanonicalUrl(rawUrl, "https://www.grailed.com/");
    const title = grailedTitle(hit);
    const image = firstGrailedListingImage(hit.image_url) || firstGrailedListingImage(hit.image)
        || firstGrailedListingImage(hit.cover_photo) || firstGrailedListingImage(hit.coverPhoto)
        || firstGrailedListingImage(hit.photos) || firstGrailedListingImage(hit.images);
    const price = mode === "sold"
        ? valueNumber(hit.sold_price) || valueNumber(hit.soldPrice) || valueNumber(hit.price)
        : valueNumber(hit.price) || valueNumber(hit.current_price) || valueNumber(hit.listing_price);
    if (!url || !title || !image || price <= 0)
        return null;
    return {
        ...hit,
        url,
        title,
        brand: grailedBrand(hit) || "Unspecified",
        price,
        currency: "USD",
        image,
        size: valueText(hit.pretty_size) || valueText(hit.prettySize)
            || valueText(hit.display_size) || valueText(hit.displaySize) || valueText(hit.size),
        condition: grailedCondition(hit, mode === "sold"),
        shipping: grailedShipping(hit),
        description: mode === "sold"
            ? "Historical sold-price evidence returned by Grailed's public listing index."
            : "Active listing returned by Grailed's public listing index.",
    };
}

},
"_shared/resale-marketplace-v32/api/zenmarket-search/route.js": (exports, __load) => {
"use strict";
Object.defineProperty(exports, "__esModule", { value: true });
exports.dynamic = exports.runtime = void 0;
exports.POST = POST;
const zenmarket_source_parsers_js_1 = __load("_shared/resale-marketplace-v32/lib/zenmarket-source-parsers.js");
exports.runtime = "edge";
exports.dynamic = "force-dynamic";
const WORKER_REVISION = "live-source-ranking-v26";
const MAX_BODY_BYTES = 2_000_000;
const TOTAL_TIMEOUT_MS = 12_000;
const ATTEMPT_TIMEOUT_MS = 4_500;
const CONFIG = {
    "Mercari Japan": {
        page: "mercari.aspx",
        storeId: 27,
        endpointNames: ["mercari.aspx/getProducts", "mercari.aspx/GetProducts"],
        sort: "sort=new&order=desc",
        directSearch: (query, page) => page === 1 ? [
            `https://jp.mercari.com/en/search?keyword=${encodeURIComponent(query)}`,
            `https://jp.mercari.com/en/search?keyword=${encodeURIComponent(query)}&order=desc&sort=created_time`,
        ] : [],
    },
    "JDirectItems Auction": {
        page: "yahoo.aspx",
        storeId: 28,
        endpointNames: ["yahoo.aspx/getProducts", "yahoo.aspx/GetProducts"],
        sort: "sort=new&order=desc",
        directSearch: (query, page) => [
            `https://auctions.yahoo.co.jp/search/search?p=${encodeURIComponent(query)}&b=${Math.max(1, (page - 1) * 50 + 1)}&n=50`,
        ],
    },
    Rakuten: {
        page: "rakuten.aspx",
        storeId: 0,
        endpointNames: ["rakuten.aspx/getProducts", "rakuten.aspx/GetProducts"],
        directSearch: (query, page) => [
            `https://search.rakuten.co.jp/search/mall/${encodeURIComponent(query)}/?p=${page}`,
        ],
    },
    "Rakuten Rakuma": {
        page: "rakuma.aspx",
        storeId: 25,
        endpointNames: ["rakuma.aspx/getProducts", "rakuma.aspx/GetProducts"],
        sort: "sort=new&order=desc",
        directSearch: (query, page) => [
            `https://fril.jp/s?query=${encodeURIComponent(query)}&page=${page}`,
        ],
    },
};
function json(value, init = {}) {
    return Response.json(value, {
        ...init,
        headers: {
            "cache-control": "no-store",
            "x-rml-worker-revision": WORKER_REVISION,
            ...(init.headers || {}),
        },
    });
}
function isMarketplace(value) {
    return typeof value === "string" && Object.prototype.hasOwnProperty.call(CONFIG, value);
}
function parsedPayload(text, marketplace) {
    if (!text.trim() || (0, zenmarket_source_parsers_js_1.isZenMarketChallengeSource)(text))
        return null;
    try {
        const payload = (0, zenmarket_source_parsers_js_1.unwrapZenMarketPayload)(JSON.parse(text));
        if (!(0, zenmarket_source_parsers_js_1.zenMarketPayloadHasItems)(payload, marketplace))
            return null;
        return payload;
    }
    catch {
        return null;
    }
}
function endpointCandidates(config, query, page) {
    const pageNumber = page + 1;
    const crossParams = new URLSearchParams({
        q: query,
        p: String(pageNumber),
        searchMode: "custom",
        stores: String(config.storeId),
    });
    const body = {
        query,
        q: query,
        page: pageNumber,
        p: pageNumber,
        searchMode: "custom",
        stores: String(config.storeId),
        storeId: config.storeId,
        storeIds: [config.storeId],
    };
    const dedicatedParams = new URLSearchParams({ q: query, p: String(pageNumber) });
    if (config.sort) {
        for (const part of config.sort.split("&")) {
            const [key, value] = part.split("=");
            if (key && value)
                dedicatedParams.set(key, value);
        }
    }
    return [
        {
            endpoint: `https://zenmarket.jp/en/search.aspx/GetProducts?${crossParams.toString()}`,
            body,
        },
        {
            endpoint: `https://zenmarket.jp/search.aspx/GetProducts?${crossParams.toString()}`,
            body,
        },
        {
            endpoint: `https://zenmarket.jp/en/${config.page}/GetProducts?${dedicatedParams.toString()}`,
            body: { ...body, pageType: config.page.replace(".aspx", "") },
        },
    ];
}
function pageCandidates(config, query, page) {
    const pageNumber = page + 1;
    const encodedPlus = query.trim().split(/\s+/).filter(Boolean).map(encodeURIComponent).join("%2B");
    const encoded = encodeURIComponent(query);
    const exactSearch = `https://zenmarket.jp/en/search.aspx?q=${encodedPlus}&p=${pageNumber}&searchMode=custom&stores=${config.storeId}`;
    const dedicated = `https://zenmarket.jp/en/${config.page}?q=${encoded}&p=${pageNumber}${config.sort ? `&${config.sort}` : ""}`;
    return [
        { endpoint: exactSearch, kind: "zenmarket-page" },
        { endpoint: dedicated, kind: "zenmarket-page" },
        ...config.directSearch(query, pageNumber).map((endpoint) => ({ endpoint, kind: "official-store" })),
    ];
}
function browserHeaders(endpoint, sourceUrl, jsonRequest = false) {
    const parsed = new URL(endpoint);
    const headers = {
        accept: jsonRequest
            ? "application/json, text/javascript, */*; q=0.01"
            : "text/html,application/xhtml+xml,application/json;q=0.9,*/*;q=0.7",
        "accept-language": "en-US,en;q=0.9",
        "cache-control": "no-cache",
        pragma: "no-cache",
        "user-agent": "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 Chrome/150 Safari/537.36",
    };
    if (parsed.hostname.endsWith("zenmarket.jp")) {
        headers.origin = "https://zenmarket.jp";
        headers.referer = sourceUrl;
    }
    if (jsonRequest) {
        headers["content-type"] = "application/json; charset=UTF-8";
        headers["x-requested-with"] = "XMLHttpRequest";
    }
    return headers;
}
async function readCandidate(endpoint, sourceUrl, requestSignal, init) {
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), ATTEMPT_TIMEOUT_MS);
    const abort = () => controller.abort();
    requestSignal.addEventListener("abort", abort, { once: true });
    try {
        const upstream = await fetch(endpoint, {
            redirect: "follow",
            cache: "no-store",
            ...init,
            signal: controller.signal,
        });
        const contentLength = Number(upstream.headers.get("content-length") || "0");
        if (contentLength > MAX_BODY_BYTES)
            return { text: "", status: 413 };
        const text = (await upstream.text()).slice(0, MAX_BODY_BYTES);
        return { text, status: upstream.status };
    }
    catch {
        return { text: "", status: 0 };
    }
    finally {
        clearTimeout(timer);
        requestSignal.removeEventListener("abort", abort);
    }
}
async function fetchCatalogCandidate(endpoint, sourceUrl, body, marketplace, requestSignal) {
    const result = await readCandidate(endpoint, sourceUrl, requestSignal, {
        method: "POST",
        headers: browserHeaders(endpoint, sourceUrl, true),
        body: JSON.stringify(body),
    });
    return { data: result.status >= 200 && result.status < 300 ? parsedPayload(result.text, marketplace) : null, status: result.status };
}
async function fetchPageCandidate(endpoint, kind, sourceUrl, marketplace, requestSignal) {
    const result = await readCandidate(endpoint, sourceUrl, requestSignal, {
        method: "GET",
        headers: browserHeaders(endpoint, sourceUrl, false),
    });
    if (result.status < 200 || result.status >= 300 || (0, zenmarket_source_parsers_js_1.isZenMarketChallengeSource)(result.text)) {
        return { data: null, status: result.status };
    }
    const records = marketplace === "Rakuten Rakuma"
        ? (kind === "official-store" ? [] : __load("_shared/resale-marketplace-v32/lib/frontend-marketplaces.js").parseServerMarketplaceSource(result.text, marketplace, endpoint).map(card => ({...card,itemCode:new URL(card.url).searchParams.get("itemCode") || "",currency:"USD",imageUrl:card.image})).filter(card=>card.itemCode))
        : kind === "zenmarket-page"
        ? (0, zenmarket_source_parsers_js_1.parseZenMarketPageSource)(result.text, marketplace, endpoint)
        : (0, zenmarket_source_parsers_js_1.parseOfficialStorePageSource)(result.text, marketplace, endpoint);
    return { data: records.length ? { Items: records } : null, status: result.status };
}
async function POST(request) {
    let body;
    try {
        body = await request.json();
    }
    catch {
        return json({ ok: false, partial: true, data: null, error: "Invalid JSON request." });
    }
    if (!isMarketplace(body.marketplace)) {
        return json({ ok: false, partial: true, data: null, error: "Unsupported ZenMarket marketplace." });
    }
    const query = String(body.query || "").trim().slice(0, 160);
    const page = Math.max(0, Math.min(20, Number(body.page) || 0));
    if (!query)
        return json({ ok: false, partial: true, data: null, error: "A search query is required." });
    const marketplace = body.marketplace;
    const config = CONFIG[marketplace];
    const sourceQuery = query.trim().split(/\s+/).filter(Boolean).map(encodeURIComponent).join("%2B");
    const sourceUrl = `https://zenmarket.jp/en/search.aspx?q=${sourceQuery}&p=${page + 1}&searchMode=custom&stores=${config.storeId}`;
    const totalController = new AbortController();
    const totalTimer = setTimeout(() => totalController.abort(), TOTAL_TIMEOUT_MS);
    const abort = () => totalController.abort();
    request.signal.addEventListener("abort", abort, { once: true });
    const attempts = [];
    try {
        const catalogResults = await Promise.all(endpointCandidates(config, query, page).map(async (candidate) => {
            const result = await fetchCatalogCandidate(candidate.endpoint, sourceUrl, candidate.body, marketplace, totalController.signal);
            attempts.push({ endpoint: candidate.endpoint, status: result.status, kind: "catalog" });
            return result;
        }));
        const catalog = catalogResults.find((result) => result.data !== null);
        if (catalog?.data !== null && catalog?.data !== undefined) {
            return json({
                ok: true,
                partial: false,
                data: catalog.data,
                sourceUrl,
                storeId: config.storeId,
                upstreamStatus: catalog.status,
                attempts,
            });
        }
        const pageResults = await Promise.all(pageCandidates(config, query, page).map(async (candidate) => {
            const result = await fetchPageCandidate(candidate.endpoint, candidate.kind, sourceUrl, marketplace, totalController.signal);
            attempts.push({ endpoint: candidate.endpoint, status: result.status, kind: candidate.kind });
            return result;
        }));
        const pageResult = pageResults.find((result) => result.data !== null);
        if (pageResult?.data !== null && pageResult?.data !== undefined) {
            return json({
                ok: true,
                partial: false,
                data: pageResult.data,
                sourceUrl,
                storeId: config.storeId,
                upstreamStatus: pageResult.status,
                attempts,
            });
        }
        return json({
            ok: false,
            partial: true,
            data: null,
            sourceUrl,
            storeId: config.storeId,
            attempts,
            recovery: "zenmarket-empty",
            error: "No complete ZenMarket products were returned by the store catalog, normal store pages, or official source-market fallbacks.",
        });
    }
    finally {
        clearTimeout(totalTimer);
        request.signal.removeEventListener("abort", abort);
    }
}

},
"_shared/resale-marketplace-v32/api/grailed-search/route.js": (exports, __load) => {
"use strict";
Object.defineProperty(exports, "__esModule", { value: true });
exports.dynamic = exports.runtime = void 0;
exports.POST = POST;
const marketplace_source_parsers_js_1 = __load("_shared/resale-marketplace-v32/lib/marketplace-source-parsers.js");
exports.runtime = "edge";
exports.dynamic = "force-dynamic";
const WORKER_REVISION = "live-source-ranking-v26";
const TOTAL_TIMEOUT_MS = 11_000;
const PER_HOST_TIMEOUT_MS = 3_500;
const MAX_RESPONSE_BYTES = 2_000_000;
const GRAILED_PAGE_SIZE = 40;
const MAX_GRAILED_PAGE = 49;
const ACTIVE_QUALITY_INDEX = "Listing_by_listing_quality_production";
const ACTIVE_INDEXES = new Set([
    ACTIVE_QUALITY_INDEX,
    "Listing_by_heat_recency_production",
    "Listing_by_date_added_production",
    "Listing_production",
]);
const SOLD_INDEX = "Listing_sold_production";
const ACTIVE_STALE_AFTER_MS = 1000 * 60 * 60 * 24 * 365 * 3;
// This list removes only search-language filler. Brand/designer words remain.
const QUERY_STOP_WORDS = new Set(["a", "an", "and", "for", "in", "of", "on", "or", "the", "to", "with", "x"]);
function json(value, headers = {}) {
    return Response.json(value, {
        status: 200,
        headers: {
            "cache-control": "no-store, max-age=0",
            "x-rml-worker-revision": WORKER_REVISION,
            ...headers,
        },
    });
}
function invalid(message, status = 400) {
    return Response.json({ error: message, workerRevision: WORKER_REVISION }, {
        status,
        headers: { "cache-control": "no-store", "x-rml-worker-revision": WORKER_REVISION },
    });
}
async function limitedText(response) {
    if (!response.body)
        return "";
    const reader = response.body.getReader();
    const decoder = new TextDecoder();
    let size = 0;
    let body = "";
    try {
        while (true) {
            const { done, value } = await reader.read();
            if (done)
                break;
            if (!value?.byteLength)
                continue;
            const remaining = MAX_RESPONSE_BYTES - size;
            if (remaining <= 0) {
                await reader.cancel();
                break;
            }
            const chunk = value.byteLength > remaining ? value.subarray(0, remaining) : value;
            size += chunk.byteLength;
            body += decoder.decode(chunk, { stream: true });
            if (value.byteLength > remaining) {
                await reader.cancel();
                break;
            }
        }
        body += decoder.decode();
        return body;
    }
    finally {
        reader.releaseLock();
    }
}
/** Standard Algolia DNS names. */
function candidateHosts(appId) {
    const normalized = appId.toLowerCase();
    return [
        `${normalized}-dsn.algolia.net`,
        `${normalized}.algolia.net`,
        `${normalized}-1.algolianet.com`,
        `${normalized}-2.algolianet.com`,
        `${normalized}-3.algolianet.com`,
    ];
}
function valueText(value) {
    return typeof value === "string" ? value.trim()
        : typeof value === "number" && Number.isFinite(value) ? String(value) : "";
}
function valueNumber(value) {
    const parsed = Number.parseFloat(String(value ?? "").replace(/[^\d.]/g, ""));
    return Number.isFinite(parsed) && parsed > 0 ? parsed : 0;
}
function flattenText(value, depth = 0) {
    if (depth > 3 || value === null || value === undefined)
        return "";
    if (typeof value === "string" || typeof value === "number")
        return String(value);
    if (Array.isArray(value))
        return value.slice(0, 20).map((entry) => flattenText(entry, depth + 1)).join(" ");
    if (typeof value === "object") {
        return Object.values(value).slice(0, 30)
            .map((entry) => flattenText(entry, depth + 1)).join(" ");
    }
    return "";
}
function normalizedWords(value) {
    return value.toLowerCase().normalize("NFKD")
        .replace(/[\u0300-\u036f]/g, "")
        .replace(/[^a-z0-9]+/g, " ")
        .trim();
}
function queryTokens(query) {
    return [...new Set(normalizedWords(query).split(/\s+/)
            .filter((token) => token.length >= 2 && !QUERY_STOP_WORDS.has(token)))];
}
function hitSearchText(hit) {
    return normalizedWords([
        hit.title, hit.display_title, hit.displayTitle, hit.name,
        hit.designers, hit.designer_names, hit.designerNames, hit.brand,
        hit.description, hit.category, hit.category_path, hit.categoryPath, hit.subcategory,
    ].map((value) => flattenText(value)).join(" "));
}
function queryRelevanceScore(hit, query) {
    const words = queryTokens(query);
    if (!words.length)
        return 0;
    const haystack = hitSearchText(hit);
    if (!words.every((word) => haystack.includes(word)))
        return -1;
    const phrase = normalizedWords(query);
    let score = words.length * 20;
    if (phrase && haystack.includes(phrase))
        score += 100;
    const title = normalizedWords(candidateTitle(hit));
    if (phrase && title.includes(phrase))
        score += 150;
    for (const word of words)
        if (title.includes(word))
            score += 20;
    return score;
}
function dateValue(value) {
    if (typeof value === "number" && Number.isFinite(value)) {
        const milliseconds = value < 10_000_000_000 ? value * 1000 : value;
        return milliseconds > 0 ? milliseconds : 0;
    }
    if (typeof value !== "string" || !value.trim())
        return 0;
    if (/^\d{10,13}$/.test(value.trim())) {
        const numeric = Number(value.trim());
        return numeric < 10_000_000_000 ? numeric * 1000 : numeric;
    }
    const parsed = Date.parse(value);
    return Number.isFinite(parsed) ? parsed : 0;
}
function latestActivity(hit) {
    return Math.max(dateValue(hit.updated_at), dateValue(hit.updatedAt), dateValue(hit.price_updated_at), dateValue(hit.priceUpdatedAt), dateValue(hit.created_at), dateValue(hit.createdAt), dateValue(hit.listed_at), dateValue(hit.listedAt));
}
function activeHitIsCurrent(hit) {
    if (hit.sold === true || hit.deleted === true || hit.archived === true || hit.hidden === true)
        return false;
    if (hit.sold_at || hit.soldAt || hit.deleted_at || hit.deletedAt)
        return false;
    const status = normalizedWords(valueText(hit.status) || valueText(hit.state));
    if (status && /sold|deleted|removed|archived|expired|inactive/.test(status))
        return false;
    const activity = latestActivity(hit);
    return !activity || Date.now() - activity <= ACTIVE_STALE_AFTER_MS;
}
function candidateUrl(hit) {
    const id = valueText(hit.id) || valueText(hit.objectID);
    if (!/^\d+$/.test(id))
        return "";
    const explicit = valueText(hit.url) || valueText(hit.web_url) || valueText(hit.webUrl)
        || valueText(hit.pretty_path) || valueText(hit.prettyPath) || valueText(hit.path);
    const slug = valueText(hit.slug).replace(new RegExp(`^${id}-?`), "");
    const raw = explicit || `/listings/${id}${slug ? `-${slug}` : ""}`;
    try {
        const parsed = new URL(raw, "https://www.grailed.com/");
        if (!/(^|\.)grailed\.com$/i.test(parsed.hostname) || !/^\/listings\/\d+(?:-[^/?#]+)?\/?$/i.test(parsed.pathname))
            return "";
        parsed.search = "";
        parsed.hash = "";
        return parsed.toString();
    }
    catch {
        return "";
    }
}
function candidateTitle(hit) {
    return valueText(hit.title) || valueText(hit.display_title) || valueText(hit.displayTitle) || valueText(hit.name);
}
function grailedHydrationCandidate(hit) {
    const url = candidateUrl(hit);
    const title = candidateTitle(hit);
    const id = valueText(hit.id) || valueText(hit.objectID);
    if (!url || title.length < 3 || /^(?:grailed|listing|untitled listing|marketplace listing)$/i.test(title))
        return null;
    const strongSignals = [
        valueNumber(hit.price) > 0 || valueNumber(hit.sold_price) > 0,
        Boolean(hit.designers || hit.designer_names || hit.designerNames || hit.brand),
        Boolean(hit.category || hit.category_path || hit.categoryPath || hit.subcategory),
        Boolean(hit.created_at || hit.createdAt || hit.sold_at || hit.soldAt),
        Boolean(hit.pretty_path || hit.prettyPath || hit.slug),
    ].filter(Boolean).length;
    if (strongSignals < 2)
        return null;
    return { id, objectID: id, title, url };
}
function payloadRoot(text) {
    const parsed = JSON.parse(text);
    const batchResults = Array.isArray(parsed.results) ? parsed.results : [];
    return batchResults[0] && typeof batchResults[0] === "object"
        ? batchResults[0]
        : parsed;
}
function sanitizeGrailedPayload(text, mode, query, index) {
    const payload = payloadRoot(text);
    const rawHits = (Array.isArray(payload.hits) ? payload.hits : [])
        .filter((value) => Boolean(value) && typeof value === "object" && !Array.isArray(value));
    const seen = new Set();
    const ranked = rawHits.flatMap((hit) => {
        const id = valueText(hit.id) || valueText(hit.objectID) || candidateUrl(hit);
        if (!id || seen.has(id))
            return [];
        const relevance = queryRelevanceScore(hit, query);
        if (relevance < 0)
            return [];
        if (mode === "active" && !activeHitIsCurrent(hit))
            return [];
        seen.add(id);
        const activity = mode === "sold"
            ? Math.max(dateValue(hit.sold_at), dateValue(hit.soldAt), latestActivity(hit))
            : latestActivity(hit);
        return [{ hit, relevance, activity }];
    }).sort((a, b) => b.relevance - a.relevance || b.activity - a.activity)
        .slice(0, GRAILED_PAGE_SIZE);
    const relevantHits = ranked.map((entry) => entry.hit);
    const hits = relevantHits.map((hit) => (0, marketplace_source_parsers_js_1.grailedHitToRecord)(hit, mode)).filter(Boolean);
    const loadedUrls = new Set(hits.map((hit) => valueText(hit.url)).filter(Boolean));
    const candidates = relevantHits.map(grailedHydrationCandidate)
        .filter((value) => value !== null && !loadedUrls.has(value.url))
        .slice(0, 16);
    const originalTotal = Math.max(0, Number(payload.nbHits) || 0);
    const page = Math.max(0, Number(payload.page) || 0);
    const nbPages = Math.max(0, Number(payload.nbPages) || 0);
    const validatedPosts = hits.length;
    const validatedTotal = page * GRAILED_PAGE_SIZE + validatedPosts;
    // A page can contain only stale or incomplete hits while later pages remain.
    const hasMore = rawHits.length > 0 && page + 1 < nbPages;
    return JSON.stringify({
        ...payload,
        hits,
        candidates,
        // Do not surface Grailed's broad historical index count as current inventory.
        nbHits: validatedTotal,
        rawNbHits: originalTotal,
        validatedPosts,
        returnedPosts: hits.length,
        page,
        nbPages,
        pageSize: GRAILED_PAGE_SIZE,
        hasMore,
        nextPage: hasMore ? page + 1 : null,
        hydrationCandidates: candidates.length,
        filteredIrrelevantOrStaleHits: Math.max(0, rawHits.length - relevantHits.length),
        filteredInvalidHits: Math.max(0, relevantHits.length - hits.length - candidates.length),
        query,
        index,
        totalIsValidatedFloor: true,
        partial: false,
    });
}
function exactSearchQuery(query) {
    const clean = query.replace(/["\\]/g, " ").replace(/\s+/g, " ").trim();
    return clean.includes(" ") ? `"${clean}"` : clean;
}
function algoliaParams(query, page) {
    return new URLSearchParams({
        query: exactSearchQuery(query),
        page: String(page),
        hitsPerPage: String(GRAILED_PAGE_SIZE),
        typoTolerance: "min",
        advancedSyntax: "true",
        removeWordsIfNoResults: "none",
        queryType: "prefixLast",
        distinct: "true",
        getRankingInfo: "true",
        attributesToRetrieve: "*",
    }).toString();
}
async function requestHost(input) {
    const controller = new AbortController();
    const timeout = setTimeout(() => controller.abort(), PER_HOST_TIMEOUT_MS);
    const abort = () => controller.abort();
    input.parentSignal.addEventListener("abort", abort, { once: true });
    const batch = input.format === "batch";
    const endpoint = batch
        ? `https://${input.host}/1/indexes/*/queries`
        : `https://${input.host}/1/indexes/${encodeURIComponent(input.index)}/query`;
    const body = batch
        ? { requests: [{ indexName: input.index, params: algoliaParams(input.query, input.page) }] }
        : {
            query: exactSearchQuery(input.query),
            page: input.page,
            hitsPerPage: GRAILED_PAGE_SIZE,
            typoTolerance: "min",
            advancedSyntax: true,
            removeWordsIfNoResults: "none",
            queryType: "prefixLast",
            distinct: true,
            getRankingInfo: true,
            attributesToRetrieve: ["*"],
        };
    try {
        const upstream = await fetch(endpoint, {
            method: "POST",
            redirect: "manual",
            cache: "no-store",
            signal: controller.signal,
            headers: {
                accept: "application/json",
                "content-type": "application/json",
                "x-algolia-application-id": input.appId,
                "x-algolia-api-key": input.apiKey,
                origin: "https://www.grailed.com",
                referer: `https://www.grailed.com/shop?query=${encodeURIComponent(input.query)}`,
            },
            body: JSON.stringify(body),
        });
        const text = await limitedText(upstream);
        return { upstream, text, endpoint };
    }
    finally {
        clearTimeout(timeout);
        input.parentSignal.removeEventListener("abort", abort);
    }
}
async function POST(request) {
    let body;
    try {
        body = await request.json();
    }
    catch {
        return invalid("The Grailed search body must be valid JSON.");
    }
    const query = typeof body.query === "string" ? body.query.trim().slice(0, 160) : "";
    const page = Math.min(MAX_GRAILED_PAGE, Math.max(0, Number.parseInt(String(body.page ?? "0"), 10) || 0));
    const mode = body.mode === "sold" ? "sold" : "active";
    const appId = typeof body.appId === "string" ? body.appId.trim() : "";
    const apiKey = typeof body.apiKey === "string" ? body.apiKey.trim() : "";
    const requestedIndex = typeof body.index === "string" ? body.index.trim() : "";
    const index = mode === "sold"
        ? SOLD_INDEX
        : requestedIndex && ACTIVE_INDEXES.has(requestedIndex) && requestedIndex !== "Listing_production"
            ? requestedIndex
            : ACTIVE_QUALITY_INDEX;
    if (!query)
        return invalid("A Grailed search query is required.");
    if (!/^[A-Z0-9]{8,20}$/i.test(appId))
        return invalid("The Grailed Algolia application ID is invalid.");
    if (!/^[a-z0-9]{20,80}$/i.test(apiKey))
        return invalid("The Grailed public search key is invalid.");
    if (mode === "sold" ? requestedIndex && requestedIndex !== SOLD_INDEX : requestedIndex && !ACTIVE_INDEXES.has(requestedIndex)) {
        return invalid("The Grailed listing index is invalid.");
    }
    const overall = new AbortController();
    const totalTimer = setTimeout(() => overall.abort(), TOTAL_TIMEOUT_MS);
    const failures = [];
    try {
        for (const host of candidateHosts(appId)) {
            if (overall.signal.aborted)
                break;
            for (const format of ["batch", "single"]) {
                if (overall.signal.aborted)
                    break;
                try {
                    const { upstream, text, endpoint } = await requestHost({
                        host, appId, apiKey, index, query, page, format, parentSignal: overall.signal,
                    });
                    if (!upstream.ok) {
                        failures.push(`${host} ${format}: HTTP ${upstream.status}`);
                        continue;
                    }
                    let sanitized = "";
                    try {
                        sanitized = sanitizeGrailedPayload(text, mode, query, index);
                    }
                    catch {
                        failures.push(`${host} ${format}: invalid JSON payload`);
                        continue;
                    }
                    return new Response(sanitized, {
                        status: 200,
                        headers: {
                            "content-type": "application/json; charset=utf-8",
                            "cache-control": "no-store, max-age=0",
                            "x-rml-worker-revision": WORKER_REVISION,
                            "x-rml-upstream-status": String(upstream.status),
                            "x-rml-algolia-host": host,
                            "x-rml-algolia-format": format,
                            "x-rml-algolia-index": index,
                            "x-rml-algolia-endpoint": endpoint,
                            "x-rml-marketplace-mode": "grailed-current-quality-index",
                        },
                    });
                }
                catch (error) {
                    failures.push(`${host} ${format}: ${error instanceof Error ? error.message : "request failed"}`);
                }
            }
        }
        return json({
            hits: [],
            candidates: [],
            nbHits: 0,
            rawNbHits: 0,
            validatedPosts: 0,
            page,
            nbPages: 0,
            partial: true,
            pageSize: GRAILED_PAGE_SIZE,
            hasMore: false,
            nextPage: null,
            recovery: "grailed-empty",
            marketplace: "Grailed",
            mode,
            query,
            index,
            failures: failures.slice(0, 8),
        }, {
            "x-rml-upstream-status": "0",
            "x-rml-partial-result": "1",
            "x-rml-marketplace-mode": "grailed-current-quality-fallback",
        });
    }
    finally {
        clearTimeout(totalTimer);
    }
}

},
};
const __cache = Object.create(null);
function __load(id) { if (Object.hasOwn(__cache,id)) return __cache[id]; const exports = {}; __cache[id] = exports; __modules[id](exports,__load); return exports; }
const __entry = __load("api/marketplace-proxy.js");
export const onRequestGet = __entry.onRequestGet;
export const onRequestPost = __entry.onRequestPost;
export const onRequestOptions = __entry.onRequestOptions;
