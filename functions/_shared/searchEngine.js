import { validatePublicUrl } from './scrapeSecurity.js';

export const CATEGORIES = ['all', 'web', 'research', 'code', 'news', 'archive', 'shopping'];
const STOP = new Set(['the','a','an','of','to','in','and','for','on','is','with','at','by','or']);
const words = text => (String(text || '').toLowerCase().match(/[\p{L}\p{N}]+/gu) || []).filter(w => !STOP.has(w));
export function plain(text) {
    return String(text || '').replace(/<[^>]*>/g, ' ').replace(/&(?:amp|quot|apos|lt|gt|nbsp|#39);/gi, m => ({'&amp;':'&','&quot;':'"','&apos;':"'",'&#39;':"'",'&lt;':'<','&gt;':'>','&nbsp;':' '}[m.toLowerCase()] || ' ')).replace(/\s+/g, ' ').trim();
}
export function canonical(raw) {
    try {
        const url = validatePublicUrl(raw);
        if (url.username || url.password) return '';
        url.hash = '';
        for (const key of [...url.searchParams.keys()]) if (/^(utm_.+|fbclid|gclid|mc_cid|mc_eid)$/i.test(key)) url.searchParams.delete(key);
        url.searchParams.sort();
        return url.href;
    } catch { return ''; }
}
const hostMatch = (host, site) => host === site || host.endsWith('.' + site);
export function parseQuery(raw, siteInput = '') {
    const sites = [];
    const excludes = [];
    const phrases = [];
    const cleaned = raw.replace(/(?:^|\s)site:([^\s]+)/gi, (_, s) => { sites.push(s); return ' '; })
        .replace(/(?:^|\s)-(?:"([^"]+)"|([^\s]+))/g, (_, a, b) => { excludes.push((a || b).toLowerCase()); return ' '; })
        .replace(/"([^"]+)"/g, (_, p) => { phrases.push(p.toLowerCase()); return p; }).trim().replace(/\s+/g,' ');
    if (siteInput) sites.push(siteInput);
    const domains = [...new Set(sites.map(s => s.toLowerCase().replace(/^https?:\/\//, '').replace(/\/$/, '')))];
    if (domains.some(s => !/^[a-z0-9](?:[a-z0-9.-]*[a-z0-9])?\.[a-z]{2,63}$/.test(s))) throw new Error('Use a valid domain for site: or the domain filter.');
    if (!cleaned) throw new Error('Enter search keywords, not only filters.');
    return { text: cleaned, domains, excludes, phrases, tokens: [...new Set(words(cleaned))].slice(0, 24) };
}
function urlFor(base, params) {
    const u = new URL(base);
    for (const [key, value] of Object.entries(params)) { if(Array.isArray(value)) for(const item of value) u.searchParams.append(key,String(item)); else u.searchParams.set(key, String(value)); }
    return u.href;
}
class ProviderError extends Error {
    constructor(code,httpStatus){super(code);this.code=code;this.httpStatus=httpStatus;}
}
function discard(body){try{Promise.resolve(body?.cancel()).catch(()=>{});}catch{}}
async function getJson(url, fetcher, headers = {}) {
    // Workers compatibility dates before 2026-12-22 may reject redirect:"error"
    // before any network request. Manual mode works without an opt-in flag.
    let r, current = validatePublicUrl(url);
    const originalOrigin = current.origin;
    for(let hop=0;hop<=2;hop++) {
        try {r=await fetcher(current.href,{redirect:'manual',headers:{Accept:'application/json','User-Agent':'ScrapeWebsite/2.2 (https://scrapewebsite.pages.dev/)',...headers}});}
        catch(e){if(e instanceof ProviderError)throw e;throw new ProviderError('network_error');}
        if(![301,302,303,307,308].includes(r.status))break;
        const location=r.headers.get('location');discard(r.body);
        if(!location||hop===2)throw new ProviderError('redirect_blocked',r.status);
        try {
            const next=validatePublicUrl(new URL(location,current).href);
            // Prevent credential leakage, downgrades and redirects to other hosts.
            if(next.protocol!=='https:'||next.origin!==originalOrigin)throw new Error();
            current=next;
        } catch {throw new ProviderError('redirect_blocked',r.status);}
    }
    if (!r.ok) {discard(r.body);throw new ProviderError(r.status===429?'rate_limited':r.status===401||r.status===403?'access_denied':'upstream_http',r.status);}
    if (!r.body) throw new ProviderError('empty_response');
    const reader=r.body.getReader();let size=0,text='';const decoder=new TextDecoder();
    try {
        while(true){const {done,value}=await reader.read();if(done)break;size+=value.byteLength;if(size>2_000_000)throw new ProviderError('response_too_large');text+=decoder.decode(value,{stream:true});}
        try {return JSON.parse(text+decoder.decode());}catch{throw new ProviderError('invalid_json');}
    } finally {try{Promise.resolve(reader.cancel()).catch(()=>{});}catch{}}
}
const list=x=>{if(!Array.isArray(x))throw new ProviderError('unexpected_response');return x;};
function result(title,url,description,date,extra={}) { return {title,url,description,publishedAt:date,...extra}; }
function providers(env) {
    const p = [
        {id:'wikipedia',label:'Wikipedia',category:'web',run:async(q,f)=>{
            try {return list((await getJson(urlFor('https://en.wikipedia.org/w/rest.php/v1/search/page',{q,limit:30}),f)).pages).map(x=>result(x.title,`https://en.wikipedia.org/wiki/${encodeURIComponent(x.key || x.title)}`,x.excerpt || x.description));}
            catch(e){if(e.code==='rate_limited'||e.code==='access_denied')throw e;
                const d=await getJson(urlFor('https://en.wikipedia.org/w/api.php',{action:'query',list:'search',srsearch:q,srlimit:30,format:'json',formatversion:2}),f);
                return list(d.query?.search).map(x=>result(x.title,`https://en.wikipedia.org/wiki/${encodeURIComponent(x.title.replace(/ /g,'_'))}`,x.snippet));}
        }},
        {id:'openlibrary',label:'Open Library',category:'web',run:async(q,f)=>list((await getJson(urlFor('https://openlibrary.org/search.json',{q,limit:25,fields:'key,title,author_name,first_publish_year'}),f)).docs).filter(x=>/^\/works\/OL[0-9]+W$/.test(x.key||'')).map(x=>result(x.title,`https://openlibrary.org${x.key}`,(Array.isArray(x.author_name)?x.author_name:[]).join(', '),x.first_publish_year?String(x.first_publish_year):null,{detail:'Book catalog'}))},
        {id:'crossref',label:'Crossref',category:'research',run:async(q,f)=>list((await getJson(urlFor('https://api.crossref.org/works',{query:q,rows:30,select:'DOI,title,abstract,published,container-title,URL'}),f)).message?.items).map(x=>result(x.title?.[0],x.URL || (x.DOI && `https://doi.org/${x.DOI}`),x.abstract || x['container-title']?.[0], x.published?.['date-parts']?.[0]?.map((v,i)=>i?String(v).padStart(2,'0'):v).join('-')))},
        {id:'github',label:'GitHub',category:'code',run:async(q,f)=>list((await getJson(urlFor('https://api.github.com/search/repositories',{q,per_page:30}),f,{Accept:'application/vnd.github+json'})).items).map(x=>result(x.full_name,x.html_url,x.description,null,{updatedAt:x.updated_at,detail:`${x.stargazers_count || 0} stars · ${x.language || 'Repository'}`}))},
        {id:'npm',label:'npm',category:'code',run:async(q,f)=>list((await getJson(urlFor('https://registry.npmjs.org/-/v1/search',{text:q,size:30}),f)).objects).map(({package:x})=>result(x?.name,x?.links?.npm,x?.description,null,{updatedAt:x?.date,detail:x?.version && `v${x.version}`}))},
        {id:'hackernews',label:'Hacker News',category:'news',run:async(q,f)=>list((await getJson(urlFor('https://hn.algolia.com/api/v1/search',{query:q,tags:'story',hitsPerPage:30}),f)).hits).map(x=>result(x.title,x.url || `https://news.ycombinator.com/item?id=${x.objectID}`,x.story_text,x.created_at,{detail:`${x.points || 0} points`}))},
        {id:'gdelt',label:'GDELT news',category:'news',run:async(q,f)=>list((await getJson(urlFor('https://api.gdeltproject.org/api/v2/doc/doc',{query:q.replace(/[^\p{L}\p{N}\s-]/gu,' ').trim(),mode:'artlist',format:'json',maxrecords:30,sort:'hybridrel',timespan:'3months'}),f)).articles).map(x=>result(x.title,x.url,x.domain,null,{updatedAt: /^\d{8}T\d{6}Z$/.test(x.seendate || '') ? x.seendate.replace(/^(\d{4})(\d{2})(\d{2})T(\d{2})(\d{2})(\d{2})Z$/,'$1-$2-$3T$4:$5:$6Z') : null,detail:x.sourcecountry}))},
        {id:'archive',label:'Internet Archive',category:'archive',run:async(q,f)=>list((await getJson(urlFor('https://archive.org/advancedsearch.php',{q:q.replace(/[^\p{L}\p{N}\s-]/gu,' '),'fl[]':['identifier','title','description','date','mediatype'],rows:30,page:1,output:'json'}),f)).response?.docs).map(x=>result(x.title,`https://archive.org/details/${encodeURIComponent(x.identifier)}`,Array.isArray(x.description)?x.description[0]:x.description,x.date,{detail:x.mediatype}))},
    ];
    if (env.SEARCH_INDEX) p.push({id:'index',label:'Local web index',category:'web',run:async(q)=>{
        const terms = words(q).slice(0,16); if (!terms.length) return [];
        const match = terms.map(w=>`"${w}"`).join(' OR ');
        const data=await env.SEARCH_INDEX.prepare('SELECT url,title,description,published_at FROM search_documents WHERE search_documents MATCH ? ORDER BY rank LIMIT 60').bind(match).all();
        return list(data.results).map(x=>result(x.title,x.url,x.description,x.published_at));
    }});
    if (env.SEARXNG_URL) p.push({id:'searxng',label:'Web metasearch',category:'web',run:async(q,f,category)=>{
        const base = validatePublicUrl(env.SEARXNG_URL); if(base.protocol !== 'https:') throw new Error('HTTPS required');
        const cats={all:'general',web:'general',research:'science',code:'it',news:'news',archive:'general',shopping:'general'};
        const d=await getJson(urlFor(base.href,{q,format:'json',categories:cats[category],pageno:1}),f);
        return list(d.results).slice(0,60).map(x=>result(x.title,x.url,x.content,x.publishedDate,{detail:x.engine}));
    }});
    if (env.EBAY_BEARER_TOKEN) p.push({id:'ebay',label:'eBay',category:'shopping',run:async(q,f)=>list((await getJson(urlFor('https://api.ebay.com/buy/browse/v1/item_summary/search',{q,limit:30}),f,{Authorization:`Bearer ${env.EBAY_BEARER_TOKEN}`,'X-EBAY-C-MARKETPLACE-ID':'EBAY_US'})).itemSummaries).map(x=>result(x.title,x.itemWebUrl,x.condition,null,{detail:x.price && `${x.price.value} ${x.price.currency}`}))});
    return p;
}
function choose(p,category) {
    if(category==='all') return p.filter(x=>x.category!=='shopping');
    return p.filter(x=>x.category===category || x.id==='searxng');
}
function normalize(item,p,index,category) {
    const url = canonical(item.url); const title = plain(item.title).slice(0,240);
    if (!url || !title) return null;
    const date = value => value && Number.isFinite(Date.parse(value)) ? new Date(value).toISOString() : null;
    return {url,title,hostname:new URL(url).hostname,description:plain(item.description).slice(0,800),source:p.id,sourceLabel:p.label,sources:[p.label],category:p.id==='searxng' && category!=='all'?category:p.category,publishedAt:date(item.publishedAt),updatedAt:date(item.updatedAt),detail:plain(item.detail).slice(0,100),providerRank:index+1};
}
export function rankResults(items, parsed, sort='relevance', since='') {
    const unique = new Map();
    for(const item of items) {
        const title=item.title.toLowerCase(), desc=item.description.toLowerCase(), hay=`${title} ${desc} ${item.hostname} ${item.url.toLowerCase()}`;
        if(parsed.domains.length && !parsed.domains.some(s=>hostMatch(item.hostname,s))) continue;
        if(parsed.excludes.some(s=>hay.includes(s)) || parsed.phrases.some(s=>!hay.includes(s))) continue;
        if(since && (!item.publishedAt || item.publishedAt < since)) continue;
        const titleTokens=new Set(words(title)), descTokens=new Set(words(desc)), urlTokens=new Set(words(item.hostname+' '+item.url));
        const count=parsed.tokens.filter(t=>titleTokens.has(t)||descTokens.has(t)||urlTokens.has(t)).length;
        if(parsed.tokens.length && !count && !hay.includes(parsed.text.toLowerCase())) continue;
        const score=parsed.tokens.reduce((n,t)=>n+(titleTokens.has(t)?8:0)+(descTokens.has(t)?3:0)+(urlTokens.has(t)?2:0),0)+ (title.includes(parsed.text.toLowerCase())?16:0)+ 8*count/Math.max(1,parsed.tokens.length)+ 6/(1+item.providerRank/5);
        const key=item.url.replace(/^http:/,'https:').replace(/\/$/,'');
        const prior=unique.get(key);
        if(prior) { const sources=[...new Set([...prior.sources,...item.sources])]; const best=score>prior.score?{...item,score}:prior; unique.set(key,{...best,sources,description:best.description || prior.description || item.description,publishedAt:best.publishedAt || prior.publishedAt || item.publishedAt}); }
        else unique.set(key,{...item,score});
    }
    return [...unique.values()].sort((a,b)=>sort==='newest' ? (b.publishedAt || '').localeCompare(a.publishedAt || '') || b.score-a.score : sort==='title'?a.title.localeCompare(b.title)||b.score-a.score:b.score-a.score || a.url.localeCompare(b.url)).map((x,i)=>({...x,rank:i+1,score:Math.round(x.score*10)/10}));
}
export async function search({query,category='all',site='',sort='relevance',since='',env={},fetcher=fetch}) {
    const parsed=parseQuery(query,site);
    const selected=choose(providers(env),category);
    const groups=new Array(selected.length);
    let next=0;
    const deadline=Date.now()+13500;
    // Keep fewer connections in flight than the platform's six-header limit.
    async function worker(){while(next<selected.length){
        const i=next++,p=selected[i],start=Date.now();
        const controller=new AbortController();let timer;
        const boundedFetch=async(url,init)=>{
            if(controller.signal.aborted)throw new ProviderError('timeout');
            return fetcher(url,{...init,signal:controller.signal});
        };
        try {
            const remaining=Math.min(6000,deadline-start);
            if(remaining<=0)throw new ProviderError('timeout');
            const q=p.id==='searxng' ? `${query}${site ? ` site:${parsed.domains[parsed.domains.length-1]}` : ''}` : parsed.text;
            const timeout=new Promise((_,reject)=>{timer=setTimeout(()=>{controller.abort();reject(new ProviderError('timeout'));},remaining);});
            const raw=await Promise.race([p.run(q,boundedFetch,category),timeout]);
            const results=raw.slice(0,60).map((x,i)=>normalize(x,p,i,category)).filter(Boolean);
            groups[i]={results,status:{id:p.id,label:p.label,state:'ok',count:results.length,elapsedMs:Date.now()-start}};
        } catch(e){groups[i]={results:[],status:{id:p.id,label:p.label,state:'unavailable',count:0,elapsedMs:Date.now()-start,reason:controller.signal.aborted?'timeout':e instanceof ProviderError?e.code:'provider_error',...(e instanceof ProviderError&&e.httpStatus?{httpStatus:e.httpStatus}:{})}};}
        finally{clearTimeout(timer);}
    }}
    await Promise.all(Array.from({length:Math.min(5,selected.length)},worker));
    return {results:rankResults(groups.flatMap(x=>x.results),parsed,sort,since),sources:groups.map(x=>x.status),webCoverage:env.SEARXNG_URL?'configured metasearch':env.SEARCH_INDEX?'local index and public sources':'public source catalogs',parsed};
}
