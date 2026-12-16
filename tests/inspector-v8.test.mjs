import test from 'node:test';
import assert from 'node:assert/strict';
import {inspectorLimits} from '../functions/_shared/inspectorLimits.js';
import {createClient,inspectPage} from '../functions/_shared/publicWeb.js';
import {crawlSite} from '../functions/_shared/siteCrawl.js';
import {onRequestPost} from '../functions/api/web-proxy.js';
const root='https://example.com';
const make=(url,text,kind='html',status=200)=>({finalUrl:url,text,kind,status,upstreamOk:status===200,headers:{},bytes:text.length,truncated:false});
test('larger inspector ceilings are bounded and zero asset limits are respected',()=>{
 const l=inspectorLimits({maxPages:500,maxDepth:99,scriptLimit:500,requestLimit:999,responseBytes:99e6,totalBytes:99e6,contentChars:99e6,mapLimit:0,dataLimit:0,frameLimit:0});
 assert.deepEqual(l,{maxPages:20,maxDepth:6,scriptLimit:36,mapLimit:0,dataLimit:0,frameLimit:0,requestLimit:40,responseBytes:2000000,totalBytes:12000000,contentChars:500000});
});
test('crawl visits more than six pages and retains individually inspectable source',async()=>{
 const get=async u=>{const p=new URL(u).pathname;if(p==='/robots.txt')return make(u,'','text',404);const n=Number(p.slice(1))||0;return make(u,`<html><title>Page ${n}</title>${Array.from({length:10},(_,i)=>`<a href="/${i}">Page</a>`).join('')}<script>fetch("/api/item${n}")</script></html>`);};
 const r=await crawlSite({get},root+'/',inspectPage,{maxPages:10,maxDepth:2,scanScripts:false});
 assert.equal(r.pages.length,10);assert.ok(r.pages.every(p=>p.content.source.includes('<title>')));assert.ok(r.candidates.some(c=>c.url.endsWith('/api/item8')));
});
test('crawl reserves page slots despite a script-heavy first page',async()=>{
 const get=async u=>{const p=new URL(u).pathname;if(p==='/robots.txt')return make(u,'','text',404);if(p.endsWith('.js'))return make(u,'fetch("/api/items")','script');return make(u,p==='/'?'<a href="/a">A</a><a href="/b">B</a>'+Array.from({length:25},(_,i)=>`<script src="/s${i}.js"></script>`).join(''):'<html>page</html>');};
 const r=await crawlSite({get},root+'/',inspectPage,{maxPages:3,requestLimit:8,scriptLimit:36});assert.equal(r.pages.length,3);assert.equal(r.requests.length,8);assert.ok(r.coverage.assetReserveSkips>0);
});
test('larger transport response and aggregate byte limits are actually enforced',async()=>{
 const c=createClient({limits:{responseBytes:2000000,totalBytes:3000000},fetcher:async u=>u.startsWith('https://cloudflare-dns.com/')?Response.json({Status:0,Answer:[{type:1,data:'93.184.216.34'}]}):new Response('x'.repeat(1800000),{headers:{'content-type':'text/plain'}})});
 try{assert.equal((await c.get(root+'/a')).bytes,1800000);const b=await c.get(root+'/b');assert.equal(b.bytes,1200000);assert.ok(b.truncated);await assert.rejects(c.get(root+'/c'),/byte budget/);assert.equal(c.stats().outboundCalls,4);}finally{c.close();}
});
test('unified web-proxy route dispatches crawl and retains legacy inspect mode',async()=>{
 const old=globalThis.fetch;globalThis.fetch=async u=>u.startsWith('https://cloudflare-dns.com/')?Response.json({Status:0,Answer:[{type:1,data:'93.184.216.34'}]}):u.endsWith('/robots.txt')?new Response('',{status:404}):new Response('<html><title>Sample</title></html>',{headers:{'content-type':'text/html'}});
 try{for(const action of ['crawl','discover']){const request=new Request('https://scraper.example.com/api/web-proxy',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({url:root+'/',action,maxPages:12})});const result=await (await onRequestPost({request,env:{}})).json();assert.equal(result.ok,true);assert.equal(result.version,'10.0.0');if(action==='crawl'){assert.equal(result.coverage.maxPages,12);assert.equal(result.pages.length,1);}else assert.equal(result.page.status,200);}}finally{globalThis.fetch=old;}
});
