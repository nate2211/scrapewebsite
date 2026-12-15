import test from 'node:test';
import assert from 'node:assert/strict';
import {navigationLinks,robotsPolicy,crawlSite,rankReferences} from '../functions/_shared/siteCrawl.js';
import {inspectPage,createClient} from '../functions/_shared/publicWeb.js';
import {publishedHeaderLinks} from '../functions/_shared/publicApiDiscovery.js';
const root='https://example.com';
const response=(url,text,kind='html',status=200,headers={})=>({finalUrl:url,status,upstreamOk:status>=200&&status<300,kind,text,headers,bytes:text.length,jsonValid:kind==='json',jsonData:kind==='json'?JSON.parse(text):null});
test('navigation follows linked docs and pagination, excludes cross origin, credentials, forms, and assets',()=>{
 const rows=navigationLinks('<a href="/about">About</a><a href="/docs/api">Docs</a><a href="/login">Login</a><a href="/api/items">API</a><a href="/file.json">Data</a><a href="/x?token=a">Secret</a><a href="https://other.com/">Other</a><form action="/submit"></form><script>let x=\'<a href="/fake">\'</script><link rel="next" href="/catalog?page=2">',root+'/', '</catalog?page=3>; rel="next"');
 assert.deepEqual(rows.map(r=>r.url),[root+'/catalog?page=2',root+'/catalog?page=3',root+'/docs/api',root+'/about']);
});
test('robots uses matching crawler group, longest rule, wildcard and end matching',()=>{
 const p=robotsPolicy('User-agent: *\nDisallow: /\nUser-agent: ScrapeWebsite-PublicResearch\nDisallow: /private*\nAllow: /private/public$\nCrawl-delay: 2');
 assert.equal(p.delay,2);assert.equal(p.allows(root+'/docs'),true);assert.equal(p.allows(root+'/private/foo'),false);assert.equal(p.allows(root+'/private/public'),true);assert.equal(p.allows(root+'/private/public?x=1'),false);
});
test('crawler shares assets, follows pages and merges source evidence without probing APIs',async()=>{
 const calls=[];const pages={'/robots.txt':response(root+'/robots.txt','User-agent: *\nDisallow: /blocked','text'),'/':response(root+'/','<a href="/docs">docs</a><a href="/blocked">blocked</a><script src="/app.js"></script>'),'/docs':response(root+'/docs','<a href="/">Home</a><script src="/app.js"></script><script>fetch("/api/docs")</script>'),'/app.js':response(root+'/app.js','fetch("/api/items")','script')};
 const r=await crawlSite({get:async u=>{calls.push(u);return pages[new URL(u).pathname];}},root+'/',inspectPage,{maxPages:4,maxDepth:2});
 assert.deepEqual(calls,[root+'/robots.txt',root+'/',root+'/app.js',root+'/docs']);assert.equal(r.coverage.pagesScanned,2);assert.equal(r.coverage.cacheHits,1);assert.ok(r.candidates.some(c=>c.url===root+'/api/docs'));assert.ok(r.candidates.some(c=>c.url===root+'/api/items'));assert.ok(r.edges.some(e=>e.to===root+'/docs'));
});
test('crawl stops on upstream throttling and unreadable robots',async()=>{
 for(const status of [401,403,429,503]){let n=0;const r=await crawlSite({get:async u=>{n++;return n===1?response(u,'','text',404):response(u,'','error',status);}},root+'/',inspectPage);assert.equal(n,2);assert.match(r.coverage.stopped,/HTTP/);}
 let n=0;const r=await crawlSite({get:async u=>{n++;return response(u,'<html>blocked</html>','html');}},root+'/',inspectPage);assert.equal(n,1);assert.equal(r.pages.length,0);
});
test('scope enforcement checks redirected paths before network contact',async()=>{
 const calls=[];const client=createClient({fetcher:async (u)=>{if(u.startsWith('https://cloudflare-dns.com/'))return Response.json({Status:0,Answer:[{type:1,data:'93.184.216.34'}]});calls.push(u);return new Response(null,{status:302,headers:{location:'/blocked'}});}});
 try{await assert.rejects(client.get(root+'/allowed','crawl',{origin:root,allows:u=>!u.endsWith('/blocked')}),/scope/);assert.deepEqual(calls,[root+'/allowed']);}finally{client.close();}
});
test('header link discovers explicit JSON assets and actual public JSON response is labelled',async()=>{
 const hdr={link:'</catalog>; rel="alternate"; type="application/json", <https://other.com/data>; rel="alternate"; type="application/json"'};
 assert.deepEqual(publishedHeaderLinks(hdr,root).assets,[root+'/catalog']);
 const calls=[];const r=await inspectPage({get:async u=>{calls.push(u);return u===root+'/'?response(u,'<html></html>','html',200,hdr):response(u,'{"items":[1,2]}','json');}},root+'/',true,true);
 assert.deepEqual(calls,[root+'/',root+'/catalog']);const c=r.candidates.find(x=>x.url===root+'/catalog');assert.equal(c.anonymousResponse,'anonymous-json');assert.equal(c.verification,'observed');assert.deepEqual(c.shape.arrays,[{key:'items',count:2}]);
});
test('rank distinguishes conflicting methods and documented GET evidence',()=>{const base={url:root+'/data',sourceUrl:root,confidence:'high'};const rows=rankReferences([{...base,method:'GET'},{...base,method:'POST'},{...base,url:root+'/docs-data',method:'GET',documentedPublic:true}]);assert.equal(rows[0].category,'documented-get');assert.equal(rows.find(x=>x.url===base.url&&x.method==='GET').category,'ambiguous-method');});
