import test from 'node:test';
import assert from 'node:assert/strict';
import {crawlSite,navigationLinks,sitemapLocations} from '../functions/_shared/siteCrawl.js';
import {inspectPage} from '../functions/_shared/publicWeb.js';
import {resourceReferences} from '../functions/_shared/resourceDiscovery.js';
import {mergeCandidates} from '../functions/_shared/deepDiscovery.js';
import {collectRenderedReferences,startNetworkObservation,observationScript} from '../src/utils/pageObservation.mjs';
import {normalizeCapture} from '../src/utils/captureImport.mjs';
const root='https://example.com';
const page=(url,text,kind='html',status=200,headers={})=>({finalUrl:url,status,upstreamOk:status>=200&&status<300,kind,text,headers,bytes:text.length,jsonValid:false,truncated:false});
test('published sitemap fallback reaches all 20 requested pages when the home page has no links',async()=>{
 const calls=[];const client={get:async u=>{calls.push(u);const p=new URL(u).pathname;if(p==='/robots.txt')return page(u,`User-agent: *\nDisallow: /blocked\nSitemap: ${root}/sitemap.xml`,'text');if(p==='/sitemap.xml')return page(u,`<urlset>${Array.from({length:22},(_,i)=>`<url><loc>${root}/item/${i}</loc></url>`).join('')}<url><loc>${root}/blocked</loc></url></urlset>`,'xml');return page(u,'<html><title>Public page</title></html>');}};
 const result=await crawlSite(client,root+'/',inspectPage,{maxPages:20,maxDepth:6,requestLimit:40,scanScripts:false});assert.equal(result.pages.length,20);assert.equal(result.coverage.sitemapsScanned,1);assert.equal(result.coverage.navigation.sitemapPages,22);assert.equal(result.coverage.navigation.blockedByRobots,1);assert.ok(!calls.includes(root+'/blocked'));assert.match(result.coverage.stopped,/Selected page limit/);assert.ok(result.requests.some(x=>x.requestType==='sitemap'&&x.method==='GET'));
});
test('public navigation queries and explicit extra seeds work without inventing pages',async()=>{
 const d={};const links=navigationLinks('<a href="/search?q=books&amp;page=2">Search</a><a href="/a?token=secret">No</a><a href="/a?other=1">No</a><area href="/map">',root+'/', '',d);assert.deepEqual(links.map(x=>x.url),[root+'/search?q=books&page=2',root+'/map']);assert.equal(d.unsupportedQuery,1);
 const result=await crawlSite({get:async u=>u.endsWith('/robots.txt')?page(u,'','text',404):page(u,'<html></html>')},root+'/',inspectPage,{maxPages:4,additionalPages:[root+'/item', 'https://other.com/',root+'/login'],scanScripts:false});assert.deepEqual(result.pages.map(x=>x.finalUrl),[root+'/',root+'/item']);assert.match(result.coverage.stopped,/Traversal exhausted: 2 of 4/);
});
test('sitemap indexes and blocked external locations stay within origin',()=>{
 assert.deepEqual(sitemapLocations(`<sitemapindex><sitemap><loc>${root}/map.xml</loc></sitemap><sitemap><loc>https://other.com/map.xml</loc></sitemap></sitemapindex>`,root+'/sitemap.xml'),{pages:[],maps:[root+'/map.xml']});
});
test('static CSS and srcset extraction follows linked CSS imports but does not replay asset URLs',async()=>{
 const html='<link rel="stylesheet" href="/assets/a.css"><style>.x{background:url(/api/image)}</style><img srcset="/img/1.png 1x, /img/2.png 2x"><div style="background:url(\'/api/picture\')"></div>';
 const refs=resourceReferences(html,root+'/');assert.deepEqual(refs.styles,[root+'/assets/a.css']);assert.ok(refs.resources.some(x=>x.url===root+'/img/2.png'));assert.ok(refs.candidates.some(x=>x.url===root+'/api/picture'));
 const calls=[];const client={get:async u=>{calls.push(u);return u.endsWith('/a.css')?page(u,'@import "b.css"; .x{background:url(../api/css-image)}','text'):u.endsWith('/b.css')?page(u,'.y{background:url(/api/next)}','text'):page(u,html);}};
 const result=await inspectPage(client,root+'/',false,true,{styleLimit:4});assert.deepEqual(calls,[root+'/',root+'/assets/a.css',root+'/assets/b.css']);assert.equal(result.coverage.stylesScanned,2);assert.ok(result.candidates.some(x=>x.url===root+'/api/next'));
});
test('backend retains substantially more than 300 unique candidates',()=>{
 const rows=Array.from({length:2100},(_,i)=>({url:root+'/api/'+i,sourceUrl:root,method:'unknown',confidence:'low'}));assert.equal(mergeCandidates(rows).length,2000);
});
function withBrowser(win,doc,fn){const previous={window:globalThis.window,document:globalThis.document};globalThis.window=win;globalThis.document=doc;return Promise.resolve().then(fn).finally(()=>{for(const k of ['window','document'])if(previous[k]===undefined)delete globalThis[k];else globalThis[k]=previous[k];});}
const el=(tag,attrs={},extra={})=>({tagName:tag,getAttributeNames:()=>Object.keys(attrs),getAttribute:k=>attrs[k],childNodes:[],...extra});
test('browser snapshot walks deeper open roots, CSS, srcset and >300 records within custom caps',async()=>{
 const leaves=Array.from({length:450},(_,i)=>el('DIV',{'data-endpoint':'/api/'+i}));let nested={querySelectorAll:()=>leaves};for(let i=0;i<9;i++){const child=nested;nested={querySelectorAll:()=>[el('WIDGET',{}, {shadowRoot:child})]};}
 const doc={baseURI:root+'/',querySelectorAll:()=>[...nested.querySelectorAll(),el('IMG',{srcset:'/img/1.png 1x, /img/2.png 2x'}),el('STYLE',{}, {textContent:'.x{background:url(/api/css)}'})],styleSheets:[{href:root+'/assets/a.css',cssRules:[{cssText:'.x{background:url(../api/cssom)}'}]}]};
 const win={location:{origin:root},document:doc,performance:{getEntriesByType:()=>[]}};
 await withBrowser(win,doc,()=>{const r=collectRenderedReferences({MAX_ROWS:1000});assert.ok(r.candidates.length>450);assert.equal(r.coverage.shadows,9);assert.ok(r.candidates.some(x=>x.url===root+'/api/cssom'));assert.ok(r.candidates.some(x=>x.url===root+'/img/2.png'));const bounded=collectRenderedReferences({MAX_ROWS:10});assert.equal(bounded.candidates.length,10);assert.equal(bounded.coverage.truncated,true);});
});
test('live fetch and XHR preserve original behavior and record methods without secrets',async()=>{
 const doc={baseURI:root+'/',querySelectorAll:()=>[]};let fetchCalls=0;const original=async()=>{fetchCalls++;return {status:200};};
 class XHR{open(method,url){this.original=[method,url];}send(){this.status=204;this.listener?.();}addEventListener(event,cb){if(event==='loadend')this.listener=cb;}}
 const originalOpen=XHR.prototype.open,originalSend=XHR.prototype.send;const win={document:doc,location:{origin:root},fetch:original,XMLHttpRequest:XHR,setTimeout,performance:{getEntriesByType:()=>[]}};
 await withBrowser(win,doc,async()=>{const session=startNetworkObservation();await win.fetch(root+'/api/results?limit=5',{method:'POST'});await win.fetch(root+'/api/private?token=secret');const xhr=new win.XMLHttpRequest();xhr.open('GET','/api/items?page=2');xhr.send();const report=await session.stop();assert.equal(fetchCalls,2);assert.equal(win.fetch,original);assert.equal(XHR.prototype.open,originalOpen);assert.equal(XHR.prototype.send,originalSend);assert.equal(report.candidates.length,2);const f=report.candidates.find(x=>x.evidence==='Dynamic fetch');assert.equal(f.method,'POST');assert.equal(f.status,200);assert.deepEqual(f.queryParameters,['limit']);assert.ok(!JSON.stringify(report).includes('secret'));assert.ok(!JSON.stringify(report).includes('limit=5'));assert.equal(report.coverage.fullInterception,false);const imported=normalizeCapture(report);assert.equal(imported.candidates.find(x=>x.method==='GET').category,'other');});
});
test('opt-in cache inventory reads keys only and ignores other origins and credential routes',async()=>{
 const doc={baseURI:root+'/',querySelectorAll:()=>[]};const win={document:doc,location:{origin:root},setTimeout,caches:{keys:async()=>['private-cache-name'],open:async()=>({keys:async()=>[{url:root+'/api/cached?limit=2',method:'GET'},{url:'https://other.com/api/cached',method:'GET'},{url:root+'/api/items?token=secret',method:'GET'}]})}};
 await withBrowser(win,doc,async()=>{const r=await startNetworkObservation({ENABLE_CACHE_API:true}).stop();assert.equal(r.coverage.cacheKeys,3);assert.equal(r.candidates.length,1);assert.equal(r.candidates[0].verification,'unverified');assert.ok(!JSON.stringify(r).includes('private-cache-name'));assert.ok(!JSON.stringify(r).includes('secret'));});
});
test('downloadable observer contains timed collection and is independently parseable',()=>{const script=observationScript({MAX_ROWS:3500,OBSERVE_SECONDS:10});assert.doesNotThrow(()=>new Function(script));assert.match(script,/session.stop\(\)/);assert.match(script,/"MAX_ROWS":3500/);});
