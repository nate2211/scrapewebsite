// Optional local collector for explicitly authorized sites. Install Playwright separately.
import {writeFile} from 'node:fs/promises';
import {safeReference,looksApi,mergeCandidates} from '../functions/_shared/deepDiscovery.js';
import {collectRenderedReferences} from '../functions/_shared/renderedDiscovery.js';
const args=process.argv.slice(2), target=args[0];
const allowed=new Set((process.env.SNIFFER_ALLOWED_ORIGINS||'').split(',').map(x=>x.trim()).filter(Boolean));
const url=safeReference(target,target);
if(!url||!url.startsWith('https:')||!allowed.has(new URL(url).origin)){console.error('Usage: set SNIFFER_ALLOWED_ORIGINS to exact authorized HTTPS origins, then npm run sniff:browser -- https://your-site/path [output.json]');process.exit(2);}
const {chromium}=await import('playwright').catch(()=>{throw new Error('Install optional Playwright in this project: npm install --no-save --package-lock=false playwright; npx playwright install chromium');});
const browser=await chromium.launch({headless:true});let context;
const rows=[], pending=new Set();let requestCount=0, blocked=0;
const track=(request,status,contentType,disposition)=>{const raw=request.url(),clean=safeReference(raw,url);if(!clean||!allowed.has(new URL(clean).origin)||rows.length>=500)return;const type=request.resourceType(),method=request.method();if(!['xhr','fetch','eventsource','websocket'].includes(type)&&!looksApi(clean)&&!/(?:json|graphql)/i.test(contentType||''))return;rows.push({url:clean,sourceUrl:url,method,resourceType:type,evidence:disposition==='blocked'?'Browser request attempted; blocked by read-only policy':status?'Browser response metadata':'Browser request event',confidence:'high',verification:['blocked','attempted'].includes(disposition)?'attempted':'observed',status:status||null,contentType:contentType||null,disposition});};
try{
  context=await browser.newContext({serviceWorkers:'block',acceptDownloads:false,ignoreHTTPSErrors:false});
  await context.route('**/*',async route=>{const r=route.request();const u=safeReference(r.url(),url);if(++requestCount>150||!u||!allowed.has(new URL(u).origin)||!['GET','HEAD'].includes(r.method())||r.redirectedFrom()){blocked++;track(r,null,null,'blocked');return route.abort();}const headers={...r.headers()};for(const k of Object.keys(headers))if(/^(?:authorization|cookie|proxy-authorization|x-api-key|x-auth-token)$/i.test(k))delete headers[k];try{const res=await route.fetch({headers,maxRedirects:0,timeout:10000});if(res.status()>=300&&res.status()<400){blocked++;track(r,res.status(),null,'blocked');await res.dispose();return route.abort();}track(r,res.status(),res.headers()['content-type'],'response');await route.fulfill({response:res});await res.dispose();}catch{await route.abort().catch(()=>{});}});
  if(typeof context.routeWebSocket!=='function')throw new Error('Use a recent Playwright release supporting routeWebSocket.');
  await context.routeWebSocket('**/*',ws=>{const u=safeReference(ws.url(),url);if(u&&allowed.has(new URL(u.replace(/^ws/,'http')).origin)&&rows.length<500)rows.push({url:u,sourceUrl:url,method:'WS',evidence:'WebSocket connection attempted; blocked by read-only policy',confidence:'high',verification:'attempted'});ws.close();});
  context.on('request',request=>{if(['GET','HEAD'].includes(request.method()))track(request,null,null,'attempted');});
  context.on('response',response=>{const task=(async()=>{const headers=response.headers();track(response.request(),response.status(),headers['content-type'],'response');})();pending.add(task);task.finally(()=>pending.delete(task));});
  const page=await context.newPage();
  let navigationError=null;try{await page.goto(url,{waitUntil:'domcontentloaded',timeout:18000});await page.waitForTimeout(1800);}catch(e){navigationError=e.message;}
  const rendered=await page.evaluate(collectRenderedReferences).catch(()=>({candidates:[],coverage:{}}));await Promise.allSettled([...pending]);
  const candidates=mergeCandidates(rows,(rendered.candidates||[]).filter(r=>{try{return allowed.has(new URL(r.url).origin);}catch{return false;}}));
  const report={version:'4.0.0',target:url,candidates,coverage:{...rendered.coverage,fullInterception:false,requestEventCollection:true,requestCount,blocked,serviceWorkers:'blocked',webSocketConnections:'blocked',crossOrigin:'explicit allowlist only',redirects:'blocked'},warnings:[...(navigationError?[navigationError]:[]),'No authentication, response bodies, cookies, storage, or WebSocket payloads are collected. POST and other non-read-only attempts are recorded but blocked.']};
  const output=args[1]||'browser-sniffer-results.json';await writeFile(output,JSON.stringify(report,null,2));console.log(`Wrote ${candidates.length} references to ${output}`);
}finally{await context?.close();await browser.close();}
