import { CATEGORIES, parseQuery, search } from '../_shared/searchEngine.js';
const VERSION='2.2.0';
const response = (data,status=200,headers={})=>Response.json({version:VERSION,...data},{status,headers:{'Cache-Control':'no-store','X-Content-Type-Options':'nosniff','X-Search-Version':VERSION,...headers}});
export async function onRequestOptions() { return new Response(null,{status:204,headers:{Allow:'GET, POST, OPTIONS'}}); }
export async function onRequestGet({env={}}={}) { return response({ok:true,configuration:{metasearch:Boolean(env.SEARXNG_URL),localIndex:Boolean(env.SEARCH_INDEX),shopping:Boolean(env.EBAY_BEARER_TOKEN)},method:'POST',categories:CATEGORIES,example:{query:'randomx',category:'all',limit:20},apiKeyRequired:false}); }
export async function onRequestPost({request,env={},waitUntil}) {
    const start=Date.now(); let body;
    try {
        if (Number(request.headers.get('content-length'))>8192) return response({ok:false,error:'Request too large.'},413);
        const reader=request.body?.getReader(); if(!reader) throw new Error();
        const decoder=new TextDecoder(); let raw='',size=0;
        try { while(true){const {done,value}=await reader.read();if(done)break;size+=value.byteLength;if(size>8192)return response({ok:false,error:'Request too large.'},413);raw+=decoder.decode(value,{stream:true});}raw+=decoder.decode(); } finally {await reader.cancel().catch(()=>{});}
        body=JSON.parse(raw);
        if (!body || typeof body!=='object' || Array.isArray(body)) throw new Error();
    } catch {return response({ok:false,error:'Invalid JSON request.'},400);}
    const query=typeof body.query==='string'?body.query.trim():'';
    const category=body.category || 'all',sort=body.sort || 'relevance',site=body.site || '', since=body.since || '';
    if(!query || query.length>300 || typeof site!=='string' || site.length>253 || !CATEGORIES.includes(category) || !['relevance','newest','title'].includes(sort) || (since && (typeof since!=='string' || !/^\d{4}-\d{2}-\d{2}$/.test(since) || !Number.isFinite(Date.parse(since))))) return response({ok:false,error:'Invalid query or filters (1–300 characters required).'},400);
    try {parseQuery(query,site);} catch(e){return response({ok:false,error:e.message},400);}
    const limit=Math.min(400,Math.max(1,Math.floor(Number(body.limit)||20)));
    const page=Math.min(100,Math.max(1,Math.floor(Number(body.page)||1)));
    const key=new URL('/api/search-cache-v22',request.url); key.searchParams.set('request',JSON.stringify([query,category,site,sort,since,Boolean(env.SEARXNG_URL),Boolean(env.SEARCH_INDEX),Boolean(env.EBAY_BEARER_TOKEN)]));
    const requestId=crypto.randomUUID();
    let data, cached=false;
    // Public-query caching is opt-in; never store searches in an external log.
    const cache=env.SEARCH_CACHE==='true'?globalThis.caches?.default:null;
    if(cache) try {const hit=await cache.match(key.href); if(hit){data=await hit.json();cached=true;}} catch {}
    try {
        if(!data){data=await search({query,category,site,sort,since,env});
            if(cache && data.sources.length && data.sources.every(x=>x.state==='ok')) {const write=cache.put(key.href,new Response(JSON.stringify(data),{headers:{'Cache-Control':'public, max-age=180','Content-Type':'application/json'}})).catch(()=>{}); if(waitUntil) waitUntil(write); else await write;}
        }
        const total=data.results.length, results=data.results.slice((page-1)*limit,page*limit);
        const allFailed=data.sources.length>0 && data.sources.every(x=>x.state==='unavailable');
        if(allFailed) console.warn('search.providers_unavailable',JSON.stringify({requestId,category,sources:data.sources.map(({id,reason,httpStatus})=>({id,reason,httpStatus}))}));
        return response({ok:!allFailed,requestId,state:allFailed?'unavailable':!data.sources.length?'not_configured':data.sources.some(x=>x.state==='unavailable')?'partial':'ok',provider:'federated',query,category,count:results.length,total,page,limit,hasMore:page*limit<total,results,sources:data.sources,webCoverage:data.webCoverage,cached,elapsedMs:Date.now()-start,timestamp:new Date().toISOString(),warning:!data.sources.length?'No search source is configured for this category.':allFailed?'All selected sources are temporarily unavailable.':data.sources.some(x=>x.state==='unavailable')?'Some sources are unavailable; showing partial results.':null},allFailed?503:200,allFailed?{'Retry-After':'30'}:{});
    } catch {console.error('search.internal_error',JSON.stringify({requestId,category}));return response({ok:false,state:'internal_error',requestId,error:'Search encountered an internal error. Retry or check Pages Functions logs using the request ID.',results:[],sources:[]},500);}
}
