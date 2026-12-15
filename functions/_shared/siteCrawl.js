import {inspectorLimits} from './inspectorLimits.js';
import {safeReference, mergeCandidates, looksApi} from './deepDiscovery.js';
import {referenceCategory, classifyAnonymousResponse} from './publicApiDiscovery.js';
const restricted=/(?:^|\/)(?:admin|private|internal|login|logout|signin|signup|auth|oauth|account|session|token|checkout|cart|payment|delete|remove|unsubscribe|settings|download)(?:[/.]|$)/i;
const asset=/\.(?:js|mjs|css|map|json|xml|zip|pdf|png|jpe?g|gif|svg|webp|mp[34]|woff2?|ico|gz)(?:$)/i;
const decode=s=>String(s).replace(/&amp;|&#38;/gi,'&').replace(/&#x2f;/gi,'/');
// Only actual links, not guessed paths or form submissions.
export function navigationLinks(html,base,header=''){
 const rows=[]; const seen=new Set();
 function add(raw,rel='',label=''){
  const u=safeReference(decode(raw),base);if(!u||seen.has(u))return;
  const url=new URL(u); if(url.origin!==new URL(base).origin||restricted.test(url.pathname)||asset.test(url.pathname))return;
  if(/(?:nofollow|external)/i.test(rel))return;
  // Follow only simple navigation/pagination parameters, never signed or arbitrary query variants.
  if([...url.searchParams.keys()].some(k=>!/^(?:page|p|offset|start|limit|lang|locale)$/i.test(k)))return;
  if(looksApi(url.pathname)&&!/(?:docs?|documentation|developers?|reference|help)/i.test(url.pathname))return;
  const score=/\bnext\b/i.test(rel)?90:/(?:docs?|documentation|developers?|api-reference|reference)/i.test(url.pathname+' '+label)?80:/\bprev\b/i.test(rel)?10:30;
  seen.add(u);if(rows.length<300)rows.push({url:u,score,relation:rel||'link'});
 }
 // Ignore script, style, and comment contents; they are not navigation.
 const text=String(html||'').slice(0,2_000_000).replace(/<!--[\s\S]*?-->|<(script|style)\b[^>]*>[\s\S]*?<\/\1\s*>/gi,'');
 for(const m of text.matchAll(/<(a|link)\b([^>]{0,4000})>/gi)){
  const attrs=Object.create(null);for(const a of m[2].matchAll(/([\w:-]+)\s*=\s*(?:"([^"]*)"|'([^']*)'|([^\s>]+))/g))attrs[a[1].toLowerCase()]=a[2]??a[3]??a[4];
  if(!attrs.href||Object.hasOwn(attrs,'download')||/json/i.test(attrs.type||''))continue;
  if(m[1].toLowerCase()==='link'&&!/\b(?:next|prev)\b/i.test(attrs.rel||''))continue;
  add(attrs.href,attrs.rel,attrs.title||'');
 }
 for(const m of String(header).slice(0,16000).matchAll(/<([^>]+)>\s*;([^,]*)/g)){const rel=m[2].match(/\brel\s*=\s*(?:"([^"]+)"|([^;\s]+))/i);if(rel&&/\b(?:next|prev)\b/i.test(rel[1]||rel[2]))add(m[1],rel[1]||rel[2]);}
 return rows.sort((a,b)=>b.score-a.score);
}
// Conservative robots parser: matching crawler group, otherwise wildcard; longest path wins.
export function robotsPolicy(text){
 const groups=[];let group=null,hasRules=false;
 for(const raw of String(text).split(/\r?\n/).slice(0,10000)){
  const m=raw.replace(/#.*$/,'').match(/^\s*([^:]+):\s*(.*?)\s*$/);if(!m)continue;
  const k=m[1].trim().toLowerCase(),v=m[2];
  if(k==='user-agent'){if(!group||hasRules){group={agents:[],rules:[],delay:0};groups.push(group);hasRules=false;}group.agents.push(v.toLowerCase());}
  else if(group&&['allow','disallow','crawl-delay'].includes(k)){hasRules=true;if(k==='crawl-delay'){const n=Number(v);if(Number.isFinite(n)&&n>0)group.delay=Math.max(group.delay,n);}else if(v&&v.length<=1000)group.rules.push({allow:k==='allow',value:v});}
 }
 const exact=groups.filter(g=>g.agents.some(a=>a!=='*'&&a&&'scrapewebsite-publicresearch'.startsWith(a)));
 const selected=exact.length?exact:groups.filter(g=>g.agents.includes('*'));
 const rules=selected.flatMap(g=>g.rules).map(r=>{const end=r.value.endsWith('$');const path=end?r.value.slice(0,-1):r.value;const rx='^'+path.split('*').map(s=>s.replace(/[.*+?^${}()|[\]\\]/g,'\\$&')).join('.*')+(end?'$':'');return {...r,weight:path.replace(/\*/g,'').length,rx:new RegExp(rx)};});
 return {delay:Math.max(0,...selected.map(g=>g.delay)),allows(url){const u=new URL(url);const match=rules.filter(r=>r.rx.test(u.pathname+u.search)).sort((a,b)=>b.weight-a.weight||Number(b.allow)-Number(a.allow))[0];return !match||match.allow;}};
}
export function rankReferences(rows){
 const nonRead=new Set(rows.filter(r=>['POST','PUT','PATCH','DELETE','WS'].includes(r.method)).map(r=>r.url));
 return rows.map(r=>{const category=r.method==='GET'&&nonRead.has(r.url)&&!r.documentedPublic?'ambiguous-method':referenceCategory(r);return {...r,category,score:(r.documentedPublic?80:category==='get-reference'?45:category==='unknown'?15:0)+(r.confidence==='high'?10:r.confidence==='medium'?5:0)+Math.min(10,(r.evidenceSources?.length||1)*2)};}).sort((a,b)=>b.score-a.score);
}
export async function crawlSite(client,seed,inspectPage,opts={}){
 const limits=inspectorLimits(opts);const {maxPages,maxDepth,scriptLimit,requestLimit,totalBytes,contentChars}=limits;
 const root=new URL(seed).origin;const visited=new Set(), queued=new Set([seed]), pages=[],edges=[],warnings=[],memo=new Map(),requests=[];let stopped='',cacheHits=0,candidates=[],receivedBytes=0,retainedChars=0,assetReserveSkips=0;
 let policy;
 try{const r=await client.get(root+'/robots.txt','crawl');requests.push({url:root+'/robots.txt',status:r.status,kind:'robots',bytes:r.bytes??0});receivedBytes+=r.bytes??0;if(r.status===404||r.status===410)policy=robotsPolicy('');else if(r.upstreamOk&&!r.truncated&&r.kind==='text')policy=robotsPolicy(r.text);else stopped='robots.txt unavailable or not readable; crawl not started.';}catch{stopped='robots.txt could not be retrieved; crawl not started.';}
 if(policy?.delay>0)stopped='robots.txt specifies a crawl delay; use a slower external crawler.';
 const queue=[{url:seed,depth:0,parent:null,score:100}];
 const wrapped={async get(url,accept='auto'){
  if(stopped)throw new Error(stopped);
  const u=new URL(url);if(u.origin!==root||!policy?.allows(u.href))throw new Error('Outside crawl origin or disallowed by robots.txt.');
  const key=accept+' '+u.href;if(memo.has(key)){cacheHits++;return memo.get(key);}
  if(requests.length>=requestLimit||receivedBytes>=totalBytes){stopped='Crawl request budget reached.';throw new Error(stopped);}
  // Keep slots for remaining page navigations. Cached assets consume no slots.
  const used=client.stats?.().targetAttempts??requests.length;
  const reserve=Math.max(0,maxPages-pages.length-1);
  if(accept!=='auto'&&used>=requestLimit-reserve){assetReserveSkips++;throw new Error('Asset budget reserved for remaining page navigation.');}
  // Enforce same-origin redirects and robots policy at every hop in the real client.
  const result=await client.get(u.href,accept==='auto'?'crawl':accept,{origin:root,allows:policy.allows});
  if(new URL(result.finalUrl).origin!==root)throw new Error('Cross-origin crawl redirect blocked.');
  requests.push({url:u.href,finalUrl:result.finalUrl,status:result.status,kind:result.kind,bytes:result.bytes??0,truncated:!!result.truncated});
  receivedBytes+=result.bytes??0;memo.set(key,result);
  if([401,403,429,503].includes(result.status))stopped=`Upstream HTTP ${result.status}; crawl stopped.`;
  return result;
 }};
 while(queue.length&&pages.length<maxPages&&!stopped){
  queue.sort((a,b)=>a.depth-b.depth||b.score-a.score);const item=queue.shift();if(visited.has(item.url))continue;visited.add(item.url);
  if(!policy?.allows(item.url)){warnings.push('A linked page was skipped by robots.txt.');continue;}
  try{
   const r=await inspectPage(wrapped,item.url,opts.scanScripts!==false,opts.deepScan!==false,{...limits,inspectFrames:opts.inspectFrames===true,inspectData:opts.inspectData!==false});
   const p=r.page;visited.add(p.finalUrl);const classification=p.jsonValid?classifyAnonymousResponse(p):null;
   const allowance=Math.max(0,Math.min(contentChars,2_000_000-retainedChars));
   const source=(p.text||'').slice(0,allowance);retainedChars+=source.length;
   const doc=r.document;
   const content={source,sourceTruncated:source.length<(p.text||'').length||!!p.truncated,readableText:(doc?.textPreview||'').slice(0,Math.min(100_000,allowance)),structuredData:JSON.stringify(doc?.structured??p.jsonData??null).slice(0,Math.min(100_000,allowance)),links:(doc?.links||[]).slice(0,200),images:(doc?.images||[]).slice(0,100),headings:(doc?.headings||[]).slice(0,100),headers:p.headers,redirects:p.redirects,scannedScripts:r.scannedScripts,scannedData:r.scannedData,scannedFrames:r.scannedFrames};
   pages.push({content,url:item.url,finalUrl:p.finalUrl,parent:item.parent,depth:item.depth,status:p.status,kind:p.kind,title:r.document?.title||'',candidateCount:r.candidates.length,classification,coverage:r.coverage,warnings:r.warnings});
   candidates=mergeCandidates(candidates,r.candidates);
   if(item.depth<maxDepth&&p.kind==='html'&&p.upstreamOk&&!/\b(?:nofollow|none)\b/i.test(p.headers?.['x-robots-tag']||'')&&!/<meta\b(?=[^>]*\bname\s*=\s*["']?robots\b)(?=[^>]*\bcontent\s*=\s*["'][^"']*\b(?:nofollow|none)\b)[^>]*>/i.test(p.text)){
    for(const link of navigationLinks(p.text,r.document?.base||p.finalUrl,p.headers?.link)){
     if(new URL(link.url).origin!==root||!policy.allows(link.url))continue;
     if(edges.length<600)edges.push({from:p.finalUrl,to:link.url,relation:link.relation});
     if(queued.size<300&&!queued.has(link.url)&&!visited.has(link.url)){queued.add(link.url);queue.push({...link,depth:item.depth+1,parent:p.finalUrl});}
    }
   }
  }catch(e){warnings.push(`Page skipped: ${e.message}`);if(/budget|timed out|timeout/i.test(e.message))stopped=e.message;}
 }
 return {candidates:rankReferences(candidates),pages,edges,requests,warnings,coverage:{...limits,receivedBytes,retainedChars,assetReserveSkips,targetAttempts:client.stats?.().targetAttempts??requests.length,outboundCalls:client.stats?.().outboundCalls??null,pagesScanned:pages.length,requestsMade:requests.length,cacheHits,queuedRemaining:queue.length,stopped:stopped|| (queue.length?'Page limit reached.':'Traversal complete.'),browserEvents:false}};
}
