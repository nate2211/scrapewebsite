import test from 'node:test';
import assert from 'node:assert/strict';
import {crawlSite} from '../functions/_shared/siteCrawl.js';
import {createClient,inspectPage} from '../functions/_shared/publicWeb.js';
const root='https://example.com';
const dns=()=>Response.json({Status:0,Answer:[{type:1,data:'93.184.216.34'}]});
async function run(fetcher,seed=root+'/'){
 const client=createClient({fetcher});try{return await crawlSite(client,seed,inspectPage,{scanScripts:false,maxPages:2});}finally{client.close();}
}
test('canonical robots redirect selects canonical seed and respects its disallow rules',async()=>{
 const calls=[];const r=await run(async(u,init)=>{if(u.startsWith('https://cloudflare-dns.com/'))return dns();calls.push(u);if(u===root+'/robots.txt'){assert.match(init.headers.Accept,/text\/plain/);return new Response(null,{status:301,headers:{location:'https://www.example.com/robots.txt'}});}if(u.endsWith('/robots.txt'))return new Response('User-agent: *\nDisallow: /blocked',{headers:{'content-type':'text/plain'}});return new Response('<html><a href="/blocked">Blocked</a><a href="/docs">Docs</a></html>',{headers:{'content-type':'text/html'}});});
 assert.equal(r.coverage.effectiveSeed,'https://www.example.com/');assert.equal(r.coverage.robots.state,'loaded');assert.equal(r.pages.length,2);assert.deepEqual(calls,[root+'/robots.txt','https://www.example.com/robots.txt','https://www.example.com/','https://www.example.com/docs']);
});
test('DNS failures expose stage and preserve failed request evidence',async()=>{
 const r=await run(async()=>{throw new TypeError('failed');});assert.equal(r.pages.length,0);assert.equal(r.coverage.robots.stage,'dns');assert.match(r.coverage.stopped,/DNS request failed/);assert.equal(r.requests[0].kind,'robots-error');assert.equal(r.coverage.requestsMade,0);assert.equal(r.coverage.failedRequests,1);
});
test('missing robots is distinct from a forbidden or throttled response',async()=>{
 for(const status of [404,410,401,403,429,503]){const r=await run(async u=>u.startsWith('https://cloudflare-dns.com/')?dns():u.endsWith('/robots.txt')?new Response('',{status}):new Response('<html></html>',{headers:{'content-type':'text/html'}}));assert.equal(r.coverage.robots.status,status);assert.equal(r.pages.length,[404,410].includes(status)?1:0);assert.equal(r.coverage.robots.state,[404,410].includes(status)?'missing':'unavailable');}
});
test('unrelated robots redirect never follows the destination',async()=>{
 const calls=[];const r=await run(async u=>{if(u.startsWith('https://cloudflare-dns.com/'))return dns();calls.push(u);return new Response(null,{status:302,headers:{location:'https://other.com/robots.txt'}});});assert.deepEqual(calls,[root+'/robots.txt']);assert.equal(r.coverage.robots.stage,'redirect');assert.equal(r.pages.length,0);
});
test('HTML and plain text challenge responses do not authorize crawling',async()=>{
 for(const [text,type] of [['<html>Challenge</html>','text/html'],['Access denied','text/plain']]){const r=await run(async u=>u.startsWith('https://cloudflare-dns.com/')?dns():new Response(text,{headers:{'content-type':type}}));assert.equal(r.pages.length,0);assert.equal(r.coverage.robots.state,'unavailable');}
});
