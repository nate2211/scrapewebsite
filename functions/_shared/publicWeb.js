import {resourceReferences} from './resourceDiscovery.js';
import {inspectorLimits} from './inspectorLimits.js';
import {crawlSite,canonicalRobotsAlias} from './siteCrawl.js';
import {documentedGets,referenceCategory,classifyAnonymousResponse,publicDataLinks,publishedHeaderLinks,jsonShape} from './publicApiDiscovery.js';
import {deepReferences, jsonReferences, linkedScripts, mergeCandidates, sourceMapReference, sourceMapCandidates, pageAssetReferences, extraScriptReferences, markupCoverage,safeReference} from './deepDiscovery.js';
import { validatePublicUrl, extractPageData, stripTags } from './scrapeSecurity.js';

const REDIRECTS = new Set([301, 302, 303, 307, 308]);
const SECRET_KEY = /^(?:access[_-]?token|refresh[_-]?token|id[_-]?token|token|api[_-]?key|apikey|key|auth|authorization|password|passwd|secret|signature|sig|session(?:id)?|jwt|credential|x-amz-.+|x-goog-.+)$/i;
export class WebError extends Error {
  constructor(message, status = 400) { super(message); this.status = status; }
}
export function reply(data, status = 200) {
  return Response.json(data, {status, headers: {'Cache-Control':'no-store','X-Content-Type-Options':'nosniff'}});
}
export async function readBounded(body, limit, truncate = false) {
  if (!body) return {bytes:new Uint8Array(), truncated:false};
  const reader = body.getReader(), chunks = []; let length = 0, cut = false;
  try {
    while (true) {
      const {done,value} = await reader.read(); if (done) break;
      const remain = limit - length;
      if (value.byteLength > remain) {
        if (!truncate) { await reader.cancel(); throw new WebError('Request body too large.', 413); }
        if (remain) { chunks.push(value.subarray(0, remain)); length += remain; }
        cut = true; await reader.cancel(); break;
      }
      chunks.push(value); length += value.byteLength;
    }
  } finally { reader.releaseLock(); }
  const bytes = new Uint8Array(length); let offset = 0;
  for (const chunk of chunks) {bytes.set(chunk, offset); offset += chunk.length;}
  return {bytes,truncated:cut};
}
export async function input(context) {
  const {request,env = {}} = context;
  if (env.PUBLIC_SCRAPE_ENABLED === 'false') throw new WebError('Public scrape tools are disabled.',503);
  const own = new URL(request.url).origin;
  const origin = request.headers.get('origin');
  if ((origin && origin !== own) || request.headers.get('sec-fetch-site') === 'cross-site') throw new WebError('Cross-origin calls are not allowed.',403);
  if (!/^application\/json(?:;|$)/i.test(request.headers.get('content-type') || '')) throw new WebError('Send application/json.',415);
  if (env.PUBLIC_SCRAPE_RATE_LIMIT) {
    const key = request.headers.get('CF-Connecting-IP') || 'local';
    const result = await env.PUBLIC_SCRAPE_RATE_LIMIT.limit({key});
    if (!result.success) throw new WebError('Request limit reached. Try again later.',429);
  }
  const {bytes} = await readBounded(request.body, 16_384);
  let data; try {data = JSON.parse(new TextDecoder().decode(bytes));} catch {throw new WebError('Invalid JSON.');}
  if (!data || typeof data !== 'object' || Array.isArray(data)) throw new WebError('Expected a JSON object.');
  return data;
}
export function publicUrl(raw, env = {}, ownHost = '') {
  if (typeof raw !== 'string' || raw.length > 4096 || /__sw_param_|[{}]/.test(raw)) throw new WebError('Invalid or oversized URL.');
  const url = validatePublicUrl(raw);
  const host = url.hostname.toLowerCase().replace(/\.$/,'');
  url.hostname = host; url.hash = '';
  if (host === ownHost.toLowerCase().replace(/\.$/,'') || /\.(?:localdomain|corp|intranet|example)$/.test(host)) throw new WebError('Local or self-referencing destinations are blocked.');
  for (const key of url.searchParams.keys()) if (SECRET_KEY.test(key)) throw new WebError('Credential-like query parameters are not allowed.');
  const allow = String(env.PUBLIC_SCRAPE_HOSTS || '').split(',').map(s=>s.trim().toLowerCase()).filter(Boolean);
  if (allow.length && !allow.some(h=>host === h || (h.startsWith('*.') && host.endsWith(h.slice(1))))) throw new WebError('Destination is outside the configured public host allowlist.',403);
  return url;
}
export function isPublicAddress(value) {
  if (/^\d+\.\d+\.\d+\.\d+$/.test(value)) {
    const [a,b,c,d] = value.split('.').map(Number);
    return [a,b,c,d].every(x=>x>=0&&x<=255) && a>0 && a<224 && a!==10 && a!==127 && !(a===100&&b>=64&&b<=127) && !(a===169&&b===254) && !(a===172&&b>=16&&b<=31) && !(a===192&&(b===168||b===0||b===88&&c===99)) && !(a===198&&(b===18||b===19||b===51&&c===100)) && !(a===203&&b===0&&c===113);
  }
  // Conservative IPv6 policy: global unicast only, excluding special/documentation ranges.
  return /^[23][0-9a-f]{3}:/i.test(value) && /^[0-9a-f:]+$/i.test(value) && !/^(?:2001:|2002:|3fff:)/i.test(value);
}
async function checkDns(host, fetcher, signal, cache) {
  if (cache.has(host)) return;
  const answers = await Promise.all(['A','AAAA'].map(async type => {
    const u = new URL('https://cloudflare-dns.com/dns-query'); u.searchParams.set('name',host); u.searchParams.set('type',type);
    const res = await fetcher(u.href,{headers:{Accept:'application/dns-json'},redirect:'manual',signal});
    if (!res.ok) throw new WebError('Public DNS lookup failed.',502);
    const {bytes} = await readBounded(res.body, 64_000);
    let dns; try {dns=JSON.parse(new TextDecoder().decode(bytes));} catch {throw new WebError('Invalid DNS response.',502);}
    if (dns.Status !== 0) throw new WebError('Destination did not resolve through public DNS.',502);
    return (dns.Answer || []).filter(x=>x.type===1||x.type===28).map(x=>x.data);
  }));
  const addresses=answers.flat();
  if (!addresses.length || addresses.some(a=>!isPublicAddress(a))) throw new WebError('Destination has no public address or resolves to a restricted address.',403);
  cache.add(host);
}
function decode(bytes, contentType) {
  let charset = contentType.match(/charset\s*=\s*["']?([^\s;"']+)/i)?.[1];
  if (!charset && /html/i.test(contentType)) {
    const prefix = new TextDecoder('windows-1252').decode(bytes.subarray(0,4096));
    charset=prefix.match(/<meta\b[^>]*charset\s*=\s*["']?([^\s;"'/>]+)/i)?.[1];
  }
  try {return new TextDecoder(charset || 'utf-8').decode(bytes);} catch {return new TextDecoder().decode(bytes);}
}
export function createClient({env={},ownHost='',fetcher=globalThis.fetch,timeout=25_000,limits={}}={}) {
  const controller = new AbortController(); const timer=setTimeout(()=>controller.abort(),timeout);
  const cache=new Set(); let requests=0, transferred=0, outbound=0;
  const config=inspectorLimits(limits);
  const boundedFetch=async (...args)=>{if(outbound>=48)throw new WebError('Outbound request budget reached.',429);outbound++;return fetcher(...args);};
  return {close:()=>clearTimeout(timer), stats:()=>({targetAttempts:requests,outboundCalls:outbound,receivedBytes:transferred}), async get(raw, accept='auto', scope=null) {
    let u=publicUrl(raw,env,ownHost); const requestedUrl=u.href, redirects=[], started=Date.now(); let stage='validation';
    try {
      for (let i=0;i<=3;i++) {
        if (scope && (u.origin!==scope.origin || !scope.allows(u.href))) throw new WebError('Redirect or resource outside permitted crawl scope.',403);
        if (transferred>=config.totalBytes) throw new WebError('Total content byte budget reached.',429);
        if (requests>=config.requestLimit) throw new WebError('Request budget reached.',429);
        requests++;
        stage='dns';
        await checkDns(u.hostname,boundedFetch,controller.signal,cache);
        stage='upstream-fetch';
        const response=await boundedFetch(u.href,{method:'GET',redirect:'manual',signal:controller.signal,headers:{'User-Agent':'ScrapeWebsite-PublicResearch/5.0',Accept:accept==='robots'?'text/plain, */*;q=0.1':accept==='json'?'application/json, application/*+json;q=0.9, text/plain;q=0.5':accept==='script'?'application/javascript, text/javascript, text/plain':accept==='style'?'text/css, text/plain':accept==='sitemap'?'application/xml, text/xml, text/plain':'text/html, application/xhtml+xml, application/json;q=0.9, text/plain;q=0.8, application/xml;q=0.7'}});
        if (REDIRECTS.has(response.status)) {
          const location=response.headers.get('location'); await response.body?.cancel();
          if (!location||i===3) throw new WebError('Redirect limit reached or missing destination.',502);
          stage='redirect';
          const next=publicUrl(new URL(location,u).href,env,ownHost);
          if (u.protocol==='https:'&&next.protocol!=='https:') throw new WebError('HTTPS downgrade blocked.',403);
          if (accept==='robots'&&!canonicalRobotsAlias(u.href,next.href)) throw new WebError('robots.txt redirect outside canonical scope or path.',403);
          if (['script','asset','frame','crawl','style','sitemap'].includes(accept)&&next.origin!==u.origin) throw new WebError('Cross-origin crawl or asset redirect blocked. Use the final canonical website URL.',403);
          redirects.push({status:response.status,from:u.href,to:next.href}); u=next; continue;
        }
        const contentType=response.headers.get('content-type')||'';
        const headers=Object.fromEntries(['content-type','content-length','cache-control','etag','last-modified','retry-after','x-robots-tag'].flatMap(k=>response.headers.has(k)?[[k,response.headers.get(k)]]:[]));
        const publicLinks=[];for(const match of (response.headers.get('link')||'').slice(0,16000).matchAll(/<([^>]+)>\s*;([^,]*)/g)){const target=safeReference(match[1],u.href);if(!target)continue;const rel=match[2].match(/\brel\s*=\s*(?:"([^"]+)"|([^;\s]+))/i);const type=match[2].match(/\btype\s*=\s*(?:"([^"]+)"|([^;\s]+))/i);const relation=(rel?.[1]||rel?.[2]||'').replace(/[^\w -]/g,'');const media=(type?.[1]||type?.[2]||'').replace(/[^\w.+/-]/g,'');if(relation)publicLinks.push(`<${target}>; rel="${relation}"${media?`; type="${media}"`:''}`);if(publicLinks.length>=30)break;}if(publicLinks.length)headers.link=publicLinks.join(', ');
        const meta={requestedUrl,finalUrl:u.href,status:response.status,upstreamOk:response.ok,contentType,headers,redirects,elapsedMs:Date.now()-started};
        if (!response.ok) {await response.body?.cancel(); return {...meta,kind:'error',text:'',bytes:0,truncated:false,reason:[401,403].includes(response.status)?'access_denied':response.status===429?'rate_limited':'upstream_http_error'};}
        if (contentType && !/^(?:text\/|application\/(?:[\w.+-]*\+json|json|[\w.+-]*\+xml|xml|javascript|x-javascript|xhtml\+xml))(?:[^;]*)(?:;|$)/i.test(contentType)) {await response.body?.cancel(); return {...meta,kind:'unsupported',text:'',bytes:0,truncated:false,reason:'unsupported_content_type'};}
        stage='response-body';
        const {bytes,truncated}=await readBounded(response.body,Math.min(config.responseBytes,config.totalBytes-transferred),true);
        transferred+=bytes.length;
        const text=decode(bytes,contentType), trimmed=text.trimStart();
        let kind=/html/i.test(contentType)||/^<(?:!doctype\s+html|html\b)/i.test(trimmed)?'html':/json/i.test(contentType)?'json':/javascript/i.test(contentType)||accept==='script'?'script':/xml/i.test(contentType)?'xml':/^[\[{]/.test(trimmed)?'json':'text';
        let jsonData=null, jsonValid=false;
        if (kind==='json'&&!truncated) {try {jsonData=JSON.parse(text);jsonValid=true;} catch {/* report malformed JSON below */}}
        return {...meta,kind,text,bytes:bytes.length,truncated,jsonData,jsonValid,elapsedMs:Date.now()-started};
      }
    } catch(e) {const error=controller.signal.aborted?new WebError('Upstream request timed out.',504):e instanceof WebError?e:new WebError(stage==='dns'?'Public DNS request failed.':stage==='upstream-fetch'?'Upstream network request failed.':'Unable to process upstream response.',502);error.stage=stage;throw error;}
  }};
}
function candidateUrl(raw, base) {
  try {if (!raw || raw.includes('${') || /[{}\\]/.test(raw)) return null; return publicUrl(new URL(raw,base).href).href;} catch {return null;}
}
function apiLike(raw) {return /(?:\/api(?:\/|\?|$)|\/v\d+(?:\/|\?|$)|\/graphql(?:\/|\?|$)|\.json(?:\?|$)|\/wp-json(?:\/|\?|$)|\/openapi(?:[./?]|$)|\/rest(?:\/|\?|$))/i.test(raw);}
export function discoverLiterals(source, base, sourceUrl=base, script=false) {
  const out=[]; const seen=new Set(); const nonGet=new Set();
  function add(raw,evidence,confidence,method='unknown') {
    const url=candidateUrl(raw,base); if(!url||seen.has(url)||out.length>=300) return;
    if (nonGet.has(url) || (!apiLike(url) && evidence==='API-looking literal')) return;
    seen.add(url); out.push({url,sourceUrl,evidence,confidence,method,verification:'unverified'});
  }
  const normalized=String(source).replace(/\\\//g,'/').replace(/&amp;/g,'&');
  // Only literal URLs; no executing scripts, interpolating variables, or inventing paths.
  for(const m of normalized.matchAll(/\.open\s*\(\s*(['"])GET\1\s*,\s*(['"])([^'"\n]{1,2048})\2/gi)) add(m[3],'XMLHttpRequest GET literal','high','GET');
  for(const m of normalized.matchAll(/\b(?:axios\.get|\$\.getJSON|\$\.get)\s*\(\s*(['"])([^'"\n]{1,2048})\1/g)) add(m[2],'Explicit GET call','high','GET');
  for(const m of normalized.matchAll(/\bfetch\s*\(\s*(['"])([^'"\n]{1,2048})\1\s*(\)|,)/g)) {
    const tail=normalized.slice(m.index+m[0].length,m.index+m[0].length+250);
    const method=m[3]===')'?'GET':tail.match(/^\s*\{[^}]*?\bmethod\s*:\s*['"](GET|POST|PUT|PATCH|DELETE|HEAD)['"]/i)?.[1]?.toUpperCase()||'unknown';
    if(method==='GET'||method==='unknown') add(m[2],'Fetch call literal',method==='GET'?'high':'medium',method);
    else {const u=candidateUrl(m[2],base);if(u)nonGet.add(u);}
  }
  for(const m of normalized.matchAll(/(['"`])((?:https?:\/\/|\/)[^'"`\s<>]{1,2048})\1/g)) if(apiLike(m[2])) add(m[2],'API-looking literal','low');
  return out.filter(row=>!nonGet.has(row.url));
}
export async function parseHtml(html, url) {
  const links=[],scripts=[],apiLinks=[],headings=[],structured=[],images=[]; let base=url, title='',description='',hasBase=false;
  if(typeof HTMLRewriter==='undefined') {
    const old=extractPageData({html,url,status:200,contentType:'text/html',truncated:false});
    for(const m of html.matchAll(/<script\b[^>]*\bsrc\s*=\s*['"]([^'"]+)['"]/gi)) {const u=candidateUrl(m[1],url);if(u)scripts.push(u);}
    return {title:old.title,description:old.description,base,links:old.links,scripts,headings:old.headings,structured:old.jsonLd||[],images:old.images||[],textPreview:old.textPreview,apiLinks:[]};
  }
  const refs=[], imageRefs=[]; let heading=null, jsonSlot=-1;
  const parser=new HTMLRewriter()
    .on('base[href]',{element(e){if(!hasBase){hasBase=true;const next=candidateUrl(e.getAttribute('href'),url);if(next)base=next;}}})
    .on('title',{text(t){if(title.length<500)title+=t.text;}})
    .on('meta[name="description"], meta[property="og:description"]',{element(e){if(!description)description=(e.getAttribute('content')||'').slice(0,1000);}})
    .on('a[href], link[href], script[src]',{element(e){if(refs.length<1500)refs.push({tag:e.tagName,raw:e.getAttribute(e.tagName==='script'?'src':'href'),type:e.getAttribute('type')||''});}})
    .on('img',{element(e){if(imageRefs.length<250)imageRefs.push({raw:e.getAttribute('src')||e.getAttribute('data-src'),alt:(e.getAttribute('alt')||'').slice(0,200)});}})
    .on('h1,h2,h3,h4',{element(e){heading=null;if(headings.length<200){const h={level:Number(e.tagName.slice(1)),text:''};headings.push(h);heading=h;e.onEndTag(()=>{heading=null;});}},text(t){if(heading&&heading.text.length<300)heading.text+=t.text;}})
    .on('script[type="application/ld+json"],script[type="application/json"]',{element(e){jsonSlot=-1;if(structured.length<40){jsonSlot=structured.length;structured.push('');}e.onEndTag(()=>{jsonSlot=-1;});},text(t){if(jsonSlot>=0&&structured[jsonSlot].length<200_000)structured[jsonSlot]+=t.text.slice(0,200_000-structured[jsonSlot].length);}});
  await parser.transform(new Response(html,{headers:{'content-type':'text/html; charset=utf-8'}})).arrayBuffer();
  for(const ref of refs){const u=candidateUrl(ref.raw,base);if(!u)continue;if(ref.tag==='script'){if(scripts.length<200)scripts.push(u);}else{if(links.length<500)links.push({href:u});if(apiLike(u)||/json/i.test(ref.type))apiLinks.push({url:u,sourceUrl:url,evidence:'HTML link or JSON resource',confidence:'medium',method:'GET',verification:'unverified'});}}
  for(const ref of imageRefs){const u=candidateUrl(ref.raw,base);if(u)images.push({src:u,alt:ref.alt});}
  return {title:title.trim(),description,base,links,images,textPreview:stripTags(html).slice(0,100000),scripts:[...new Set(scripts)],headings:headings.map(h=>({...h,text:h.text.trim()})),structured:structured.flatMap(s=>{try{return [JSON.parse(s)];}catch{return [];}}),apiLinks};
}
export async function inspectPage(client, url, scanScripts=false, deepScan=false, options={}) {
  const page=await client.get(url); let candidates=[]; const warnings=[],scannedScripts=[],scannedData=[],scannedFrames=[],scannedStyles=[],resources=[];
  const add=rows=>{candidates=deepScan?mergeCandidates(candidates,rows):[...new Map([...candidates,...rows].reverse().map(row=>[row.url,row])).values()].reverse().slice(0,100);};
  let document=null, coverage={}; const limits=inspectorLimits(options); const max=deepScan?limits.scriptLimit:3;
  if(page.kind==='html' && page.upstreamOk) {
    document=await parseHtml(page.text,page.finalUrl); coverage=markupCoverage(page.text);
    const origin=new URL(page.finalUrl).origin, queue=[], dataQueue=[], frameQueue=[], styleQueue=[], visited=new Set(), mapQueue=new Map(), scriptBases=new Map();
    const enqueue=(list,items)=>{for(const u of items)if(new URL(u).origin===origin&&!list.includes(u)&&list.length<150)list.push(u);};
    function collect(html,base,source,doc){
      add(doc?.apiLinks||[]);add(discoverLiterals(html,base,source));
      if(deepScan){const found=resourceReferences(html,base,source);add(found.candidates);enqueue(styleQueue,found.styles);resources.push(...found.resources.slice(0,Math.max(0,2000-resources.length)));}
      for(const u of doc?.scripts||[])if(!scriptBases.has(u))scriptBases.set(u,base);
      enqueue(queue,doc?.scripts||[]);
      if(deepScan){const typed=publicDataLinks(html,base,source);add(typed);enqueue(dataQueue,typed.map(r=>r.url));add(deepReferences(html,base,source,'html'));for(const item of doc?.structured||[])add(jsonReferences(item,base,source));const assets=pageAssetReferences(html,base);const scripts=[...assets.scripts,...extraScriptReferences(html,base)];for(const u of scripts)if(!scriptBases.has(u))scriptBases.set(u,base);enqueue(queue,scripts);enqueue(dataQueue,assets.data);enqueue(frameQueue,assets.frames);}
    }
    collect(page.text,document.base,page.finalUrl,document);
    if(deepScan){const published=publishedHeaderLinks(page.headers,page.finalUrl);add(published.rows);enqueue(dataQueue,published.assets);}
    // Explicitly embedded public frames only; no recursive navigation or script execution.
    if(deepScan&&options.inspectFrames!==false)for(const frame of frameQueue.slice(0,limits.frameLimit)){try{const asset=await client.get(frame,'frame');scannedFrames.push({url:frame,status:asset.status,truncated:asset.truncated});if([401,403,429,503].includes(asset.status)){warnings.push('Upstream access denied or rate limited.');break;}if(asset.upstreamOk&&asset.kind==='html'){const doc=await parseHtml(asset.text,asset.finalUrl);collect(asset.text,doc.base,asset.finalUrl,doc);}}catch(e){warnings.push(`Frame not analyzed: ${e.message}`);break;}}
    let rateLimited=scannedFrames.some(x=>[401,403,429,503].includes(x.status));
    if(scanScripts&&!rateLimited)while(queue.length&&visited.size<max){
      const script=queue.shift();if(visited.has(script))continue;visited.add(script);
      try{const asset=await client.get(script,'script');scannedScripts.push({url:script,status:asset.status,truncated:asset.truncated,kind:'script'});
        if(asset.upstreamOk&&['script','text','json'].includes(asset.kind)){
          const ownerBase=scriptBases.get(script)||document.base;add(discoverLiterals(asset.text,ownerBase,asset.finalUrl,true));
          if(deepScan){add(deepReferences(asset.text,ownerBase,asset.finalUrl));const map=sourceMapReference(asset.text,asset.finalUrl);if(map&&new URL(map).origin===origin)mapQueue.set(map,ownerBase);const linked=extraScriptReferences(asset.text,asset.finalUrl).filter(x=>!visited.has(x));for(const u of linked)if(!scriptBases.has(u))scriptBases.set(u,ownerBase);enqueue(queue,linked);}
        }else warnings.push(`Script not analyzed: ${asset.status} ${script}`);
        if([401,403,429,503].includes(asset.status)){rateLimited=true;break;}
      }catch(e){warnings.push(`Script not analyzed: ${e.message}`);if(/budget|timed out/i.test(e.message))break;}
    }
    if(deepScan&&scanScripts&&!rateLimited)for(const [map,ownerBase] of [...mapQueue].slice(0,limits.mapLimit)){try{const asset=await client.get(map,'script');let payload;try{payload=JSON.parse(asset.text);}catch{}if(asset.upstreamOk&&!asset.truncated&&payload)add(sourceMapCandidates(payload,ownerBase,asset.finalUrl));scannedScripts.push({url:map,status:asset.status,truncated:asset.truncated,kind:'source-map'});if([401,403,429,503].includes(asset.status)){rateLimited=true;break;}}catch(e){warnings.push(`Source map not analyzed: ${e.message}`);break;}}
    if(deepScan&&options.inspectData!==false&&!rateLimited)for(const u of dataQueue.slice(0,limits.dataLimit)){try{const asset=await client.get(u,'asset');scannedData.push({url:u,status:asset.status,truncated:asset.truncated});if([401,403,429,503].includes(asset.status))break;if(asset.upstreamOk&&asset.jsonValid){add(documentedGets(asset.jsonData,asset.finalUrl));add(jsonReferences(asset.jsonData,asset.finalUrl,asset.finalUrl));const published=candidates.find(r=>r.url===u&&r.method==='GET'&&/Explicit JSON data link|HTTP Link: published JSON alternate/.test(r.evidence));const classification=classifyAnonymousResponse(asset);Object.assign(scannedData.at(-1),{classification,shape:jsonShape(asset.jsonData)});if(published&&classification==='anonymous-json')add([{...published,verification:'observed',status:asset.status,contentType:asset.contentType,anonymousResponse:classification,shape:jsonShape(asset.jsonData)}]);}}catch(e){warnings.push(`Data asset not analyzed: ${e.message}`);break;}}
    if(deepScan&&options.inspectStyles!==false&&!rateLimited){const seenStyles=new Set();const maxStyles=Math.min(12,Math.max(0,Number(options.styleLimit??4)||0));while(styleQueue.length&&seenStyles.size<maxStyles){const u=styleQueue.shift();if(seenStyles.has(u))continue;seenStyles.add(u);try{const css=await client.get(u,'style');scannedStyles.push({url:u,status:css.status,truncated:css.truncated});if([401,403,429,503].includes(css.status))break;if(css.upstreamOk&&/^(?:text|script)$/.test(css.kind)){const found=resourceReferences(css.text,css.finalUrl,css.finalUrl,true);add(found.candidates);enqueue(styleQueue,found.styles.filter(x=>!seenStyles.has(x)));resources.push(...found.resources.slice(0,Math.max(0,2000-resources.length)));}}catch(e){warnings.push(`Stylesheet not analyzed: ${e.message}`);break;}}}
    if(scanScripts&&queue.some(u=>!visited.has(u)))warnings.push('Script discovery reached its bounded scan budget; some scripts were not fetched.');
    coverage={...coverage,scriptsQueued:visited.size+queue.filter(u=>!visited.has(u)).length,scriptLimit:max,sourceMapsLinked:mapQueue.size,dataAssetsLinked:dataQueue.length,framesLinked:frameQueue.length};
  }else if(deepScan&&page.jsonValid){add(documentedGets(page.jsonData,page.finalUrl));add(jsonReferences(page.jsonData,page.finalUrl));}
  const nonReadUrls=new Set(candidates.filter(row=>['POST','PUT','PATCH','DELETE','WS'].includes(row.method)).map(row=>row.url));
  candidates=candidates.map(row=>({...row,category:row.method==='GET'&&nonReadUrls.has(row.url)&&!row.documentedPublic?'ambiguous-method':referenceCategory(row)}));
  const rank={'documented-get':0,'get-reference':1,'unknown':2,'metadata':3,'non-get':4,other:5};
  candidates.sort((a,b)=>(rank[a.category]??5)-(rank[b.category]??5));
  if(page.truncated)warnings.push('Initial document was truncated at the response size limit; later script tags may be missing.');
  if(document&&scanScripts){const skipped=document.scripts.filter(u=>new URL(u).origin!==new URL(page.finalUrl).origin).length;if(skipped)warnings.push(`${skipped} cross-origin script references were not fetched.`);if(!scannedScripts.length)warnings.push('No same-origin scripts were scanned. Inspect the scripts and coverage tabs for details.');}
  return {page,document,candidates,scannedScripts,scannedData,scannedFrames,scannedStyles,resources,warnings,discoveryMode:deepScan?'deep-static':'literal',coverage:{...coverage,scriptsScanned:scannedScripts.filter(x=>x.kind==='script').length,mapsScanned:scannedScripts.filter(x=>x.kind==='source-map').length,dataScanned:scannedData.length,framesScanned:scannedFrames.length,stylesScanned:scannedStyles.length,resourceReferences:resources.length,browserEvents:false}};
}
const OPERATIONS=new Set(['select','count','sum','average','min','max']);
export function compute(data, operation='select', path='') {
  if (!OPERATIONS.has(operation)||typeof path!=='string'||path.length>256) throw new WebError('Unsupported calculation or JSON path.');
  const keys=path.trim()?path.trim().split('.'):[]; if(keys.length>16||keys.some(k=>!k||['__proto__','constructor','prototype'].includes(k))) throw new WebError('Invalid JSON path.');
  let values=[data];
  for(const key of keys){const next=[];for(const val of values){if(key==='*'&&val&&typeof val==='object'){for(const v of Object.values(val)){if(next.length>=10000)throw new WebError('JSON selection too large.');next.push(v);}}else if(val!==null&&typeof val==='object'&&Object.hasOwn(val,key)){if(next.length>=10000)throw new WebError('JSON selection too large.');next.push(val[key]);}}values=next;}
  const selected=keys.includes('*')?values:values[0];
  if(operation==='select')return {operation,path,matched:values.length,value:selected??null};
  if(operation==='count')return {operation,path,matched:values.length,value:Array.isArray(selected)?selected.length:selected&&typeof selected==='object'?Object.keys(selected).length:values.length};
  const nums=(Array.isArray(selected)?selected:[selected]).filter(x=>typeof x==='number'&&Number.isFinite(x));
  if(!nums.length)throw new WebError('No finite numeric values found at this path.');
  const sum=nums.reduce((a,b)=>a+b,0);let value=operation==='sum'?sum:operation==='average'?sum/nums.length:nums.reduce((a,b)=>operation==='min'?Math.min(a,b):Math.max(a,b));
  if(!Number.isFinite(value))throw new WebError('Numeric result exceeds supported range.');
  return {operation,path,matched:nums.length,value};
}
export async function handle(context, action) {
  let client;
  try {
    const body=await input(context);
    if (['headers','cookies','authorization','token','apiKey','body'].some(k=>Object.hasOwn(body,k))) throw new WebError('Authentication and custom upstream headers or bodies are not supported.');
    if(body.method&&body.method!=='GET')throw new WebError('Only anonymous GET requests are supported.',405);
    const env=context.env||{};const ownHost=new URL(context.request.url).hostname;
    let url=publicUrl(body.url,env,ownHost);
    if(body.params!==undefined){if(!body.params||typeof body.params!=='object'||Array.isArray(body.params)||Object.keys(body.params).length>30)throw new WebError('Query parameters must be a small JSON object.');for(const [key,val] of Object.entries(body.params)){if(SECRET_KEY.test(key)||!['string','number','boolean'].includes(typeof val))throw new WebError('Invalid or credential-like query parameter.');url.searchParams.set(key,String(val));}url=publicUrl(url.href,env,ownHost);}
    const isCrawl=action==='crawl'||(action==='inspect'&&body.action==='crawl');
    const isInspect=action==='inspect'||body.action==='discover';
    client=createClient({env,ownHost,limits:isCrawl||isInspect?body:{}});
    if(isCrawl)return reply({ok:true,version:'10.0.0',transport:'cloudflare-server-proxy',...await crawlSite(client,url.href,inspectPage,body)});
    if(isInspect)return reply({ok:true,version:'10.0.0',transport:'cloudflare-server-proxy',...await inspectPage(client,url.href,body.scanScripts===true,body.deepScan===true,body)});
    const page=await client.get(url.href,'json'); let computation=null, computationError=null;
    if(body.operation){try {if(!page.jsonValid)throw new WebError('A complete valid JSON response is needed for calculations.');computation=compute(page.jsonData,body.operation,body.path??'');}catch(e){computationError=e.message;}}
    return reply({ok:true,version:'10.0.0',transport:'cloudflare-server-proxy',page,anonymousResponse:classifyAnonymousResponse(page),computation,computationError});
  } catch(e){return reply({ok:false,error:e.message||'Request failed.'},e.status||400);} finally {client?.close();}
}
