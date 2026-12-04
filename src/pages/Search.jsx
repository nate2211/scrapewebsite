import React, {useEffect,useMemo,useRef,useState} from 'react';
import {Link,useSearchParams} from 'react-router-dom';
import './Search.css';
const categories=[['all','All results'],['web','Web'],['research','Research'],['code','Code'],['news','News'],['archive','Archive'],['shopping','Shopping']];
const examples=['RandomX mining','Raf Simons archive','Cloudflare Workers','James Webb telescope'];
const PAGE_SIZE=15;
const failureLabels={timeout:'Timed out',rate_limited:'Rate limited',access_denied:'Access denied',upstream_http:'Upstream HTTP error',network_error:'Connection failed',redirect_blocked:'Unsafe or excessive redirect',invalid_json:'Invalid upstream response',unexpected_response:'Unexpected response format',response_too_large:'Response too large',empty_response:'Empty response',provider_error:'Provider error'};
const providerMessage=s=>s.state==='ok'?String(s.count):`${failureLabels[s.reason]||'Unavailable'}${s.httpStatus?` (${s.httpStatus})`:''}`;
function externalSearchLinks(query,category,site){const text=encodeURIComponent(`${query}${site?` site:${site}`:''}`);const all=[['DuckDuckGo',`https://duckduckgo.com/?q=${text}`],['Google',`https://www.google.com/search?q=${text}`]];const specific={code:['GitHub',`https://github.com/search?q=${text}&type=repositories`],research:['Google Scholar',`https://scholar.google.com/scholar?q=${text}`],news:['Google News',`https://news.google.com/search?q=${text}`],archive:['Internet Archive',`https://archive.org/search?query=${text}`],shopping:['eBay',`https://www.ebay.com/sch/i.html?_nkw=${text}`]};return specific[category]?[specific[category],...all]:all;}
const readDate=v=>v?new Date(v).toLocaleDateString(undefined,{year:'numeric',month:'short',day:'numeric',timeZone:'UTC'}):'';
function Highlight({text,query}) {
    const terms=[...new Set((query.match(/[\p{L}\p{N}]+/gu)||[]).filter(x=>x.length>2))].slice(0,15);
    if(!terms.length)return text;
    const re=new RegExp(`(${terms.map(x=>x.replace(/[.*+?^${}()|[\]\\]/g,'\\$&')).join('|')})`,'gi');
    return String(text||'').split(re).map((part,i)=>i%2?<mark key={i}>{part}</mark>:part);
}
function download(data){const blob=new Blob([JSON.stringify(data,null,2)],{type:'application/json'});const url=URL.createObjectURL(blob);const a=document.createElement('a');a.href=url;a.download='scrapewebsite-results.json';a.click();setTimeout(()=>URL.revokeObjectURL(url),1000);}
export default function Search(){
    const [params,setParams]=useSearchParams();
    const q=params.get('q')||'',category=categories.some(([v])=>v===params.get('category'))?params.get('category'):'all',sort=params.get('sort')||'relevance',site=params.get('site')||'',since=params.get('since')||'';
    const [draft,setDraft]=useState(q),[domain,setDomain]=useState(site),[date,setDate]=useState(since),[advanced,setAdvanced]=useState(Boolean(site||since)),[data,setData]=useState(null),[loading,setLoading]=useState(false),[error,setError]=useState(''),[page,setPage]=useState(1),[source,setSource]=useState(''),[retry,setRetry]=useState(0),[compact,setCompact]=useState(false);
    const ref=useRef(null);
    useEffect(()=>{setDraft(q);setDomain(site);setDate(since);},[q,site,since]);
    useEffect(()=>{
        setPage(1);setSource('');setData(null);setError('');
        if(!q){setLoading(false);return;}
        const c=new AbortController();let active=true;setLoading(true);
        const timer=setTimeout(()=>c.abort(),22000);
        (async()=>{try{const r=await fetch('/api/search',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({query:q,category,sort,site,since,limit:400}),signal:c.signal});let d;try{d=await r.json();}catch{throw new Error(`Search gateway returned HTTP ${r.status} without a JSON response. Check the Pages deployment and Functions logs.`);}if(!active)return;if(!r.ok||!d.ok){setData(Array.isArray(d.sources)?d:null);throw new Error(d.error||d.warning||`Search failed (HTTP ${r.status}).`);}setData(d);}catch(e){if(active)setError(e.name==='AbortError'?'Search timed out. Try again.':e.message);}finally{clearTimeout(timer);if(active)setLoading(false);}})();
        return()=>{active=false;clearTimeout(timer);c.abort();};
    },[q,category,sort,site,since,retry]);
    const apply=(next={})=>{const values={q,category,sort,site,since,...next};const p={};for(const [k,v] of Object.entries(values))if(v&&!(k==='category'&&v==='all')&&!(k==='sort'&&v==='relevance'))p[k]=v;setParams(p);};
    const submit=e=>{e.preventDefault();const value=draft.trim();if(!value)return;if(value===q&&domain.trim()===site&&date===since)setRetry(x=>x+1);else apply({q:value,site:domain.trim(),since:date});};
    const filtered=useMemo(()=>{const rows=data?.results||[];return source?rows.filter(x=>x.sources.includes(source)):rows;},[data,source]);
    const maxPage=Math.max(1,Math.ceil(filtered.length/PAGE_SIZE));const visible=filtered.slice((page-1)*PAGE_SIZE,page*PAGE_SIZE);
    const sourceCounts=useMemo(()=>{const map={};for(const row of data?.results||[])for(const s of row.sources)map[s]=(map[s]||0)+1;return Object.entries(map).sort((a,b)=>b[1]-a[1]);},[data]);
    const goPage=p=>{setPage(p);ref.current?.scrollIntoView({behavior:'smooth',block:'start'});};
    return <div className={`search-workspace ${q?'has-query':''}`}>
        <section className="search-hero">
            <div className="search-kicker"><span/> INDEPENDENT DISCOVERY / 02</div>
            {!q&&<><h1>Find more.<br/><em>Explore deeper.</em></h1><p className="hero-copy">One workspace for public web catalogs, research, code, news and archives. Search across sources, compare results, then investigate a page in the Scrape Lab.</p></>}
            <form className="search-form" onSubmit={submit}><label className="sr-only" htmlFor="query">Search keywords</label><div className="search-input"><svg width="23" height="23" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" aria-hidden="true"><circle cx="10.5" cy="10.5" r="6.5"/><path d="m16 16 5 5"/></svg><input id="query" value={draft} maxLength={300} onChange={e=>setDraft(e.target.value)} placeholder="Search topics, products, papers, code…" autoComplete="off" required/>{draft&&<button type="button" className="clear-query" aria-label="Clear search" onClick={()=>setDraft('')}>×</button>}<button type="submit" className="primary-search">Search <span aria-hidden="true">↗</span></button></div>
                <div className="search-options"><button type="button" className="subtle-button" aria-expanded={advanced} onClick={()=>setAdvanced(x=>!x)}>⚙ Advanced filters {advanced?'−':'+'}</button><span>Use <code>site:example.com</code>, <code>"exact phrase"</code> or <code>-exclude</code></span></div>
                {advanced&&<div className="advanced-panel"><label>Domain<input value={domain} onChange={e=>setDomain(e.target.value)} placeholder="example.com" maxLength={253}/></label><label>Published after<input type="date" value={date} onChange={e=>setDate(e.target.value)}/></label><button type="submit" className="subtle-button">Apply filters</button><button type="button" className="subtle-button" onClick={()=>{setDomain('');setDate('');apply({site:'',since:''});}}>Reset filters</button></div>}
            </form>
            <nav className="search-tabs" aria-label="Search categories">{categories.map(([v,label])=><button key={v} type="button" aria-pressed={v===category} className={v===category?'active':''} onClick={()=>apply({category:v})}>{label}</button>)}</nav>
            {!q&&<div className="example-row"><span>Try a search</span>{examples.map(x=><button key={x} onClick={()=>apply({q:x})}>{x} ↗</button>)}</div>}
        </section>
        {!q?<section className="search-intro"><article><span>01 / DISCOVER</span><h2>Search across sources</h2><p>Find catalog entries, papers, repositories, packages and articles from independent providers.</p></article><article><span>02 / REFINE</span><h2>Make results useful</h2><p>Filter by domain, publication date and source. Duplicate URLs are merged and ranked by relevance.</p></article><article><span>03 / INVESTIGATE</span><h2>Go beyond a result</h2><p>Open the Scrape Lab for structured page inspection, links, metadata and crawl controls.</p><Link to="/scrape">Open Scrape Lab ↗</Link></article></section>:
        <section className="results-layout" ref={ref} aria-busy={loading}>
            <aside className="search-sidebar"><h3>Search sources</h3><p>Live provider status</p>{data?.sources?.map(s=><div key={s.id} className="source-status"><span className={`status-dot ${s.state==='ok'?'ok':'fail'}`}/><span>{s.label}</span><small>{providerMessage(s)}</small></div>)}{!data&&<p>{loading?'Connecting to providers…':'No provider data'}</p>}
                {!!sourceCounts.length&&<><h3>Filter results</h3><button className={`filter-button ${!source?'selected':''}`} onClick={()=>{setSource('');setPage(1);}}>All sources <span>{data.results.length}</span></button>{sourceCounts.map(([s,n])=><button key={s} className={`filter-button ${source===s?'selected':''}`} onClick={()=>{setSource(s);setPage(1);}}>{s}<span>{n}</span></button>)}</>}
                <div className="coverage-note"><strong>Coverage</strong><p>{data?.webCoverage||'Public source catalogs'}. General web coverage requires a configured metasearch service or a populated local index.</p><Link to="/scrape">Open Scrape Lab ↗</Link></div>
            </aside>
            <div className="results-main"><div className="results-toolbar"><div><h2>Results for <span>“{q}”</span></h2><p aria-live="polite">{loading?'Searching independent sources…':data?`${filtered.length} matching results${Number.isFinite(data.elapsedMs)?` · ${(data.elapsedMs/1000).toFixed(2)}s`:''}${data.cached?' · cached':''}`:'Search results'}</p></div><div className="result-controls"><label className="sr-only" htmlFor="sort">Sort results</label><select id="sort" value={sort} onChange={e=>apply({sort:e.target.value})}><option value="relevance">Relevance</option><option value="newest">Newest published</option><option value="title">Title A–Z</option></select><button className="subtle-button" onClick={()=>setCompact(x=>!x)}>{compact?'Comfortable':'Compact'}</button><button className="subtle-button" disabled={!data?.results?.length} onClick={()=>download({...data,results:filtered})}>Export JSON</button></div></div>
                {loading&&<div role="status" className="loading-track"><span/></div>}
                {error&&<div className="notice" role="alert"><strong>Search temporarily unavailable</strong><p>{error}</p>{data?.requestId&&<small>Request ID: {data.requestId} · Search API {data.version||'unknown'}</small>}<div><button onClick={()=>setRetry(x=>x+1)}>Retry search</button></div></div>}
                {!loading&&(error||!filtered.length)&&<div className="external-search"><strong>Continue your search elsewhere</strong><p>These are direct search links, not results retrieved by ScrapeWebsite. Your query is sent only when you open a link.</p><div>{externalSearchLinks(q,category,site).map(([label,url])=><a key={label} href={url} target="_blank" rel="noopener noreferrer">{label} ↗</a>)}</div></div>}
                {data?.warning&&!error&&<div className="notice">{data.warning}</div>}
                {!loading&&!error&&!filtered.length&&<div className="empty-results"><h3>No matching results</h3><p>Try fewer keywords, remove domain or date filters, or select a different category.</p><button className="subtle-button" onClick={()=>apply({site:'',since:'',category:'all'})}>Reset filters and categories</button></div>}
                <div className={compact?'result-list compact':'result-list'}>{visible.map(r=><article className="result-card" key={r.url}><div className="result-top"><span className="domain-icon" aria-hidden="true">{r.hostname.replace(/^www\./,'').slice(0,1).toUpperCase()}</span><div className="domain-text"><strong>{r.hostname}</strong><span>{r.url}</span></div><span className="result-rank">#{r.rank}</span></div><a className="result-title" href={r.url} target="_blank" rel="noopener noreferrer"><Highlight text={r.title} query={q}/> <span aria-hidden="true">↗</span></a>{r.description&&<p><Highlight text={r.description} query={q}/></p>}<div className="result-meta">{r.sources.map(s=><span key={s}>{s}</span>)}{r.publishedAt&&<span>Published {readDate(r.publishedAt)}</span>}{!r.publishedAt&&r.updatedAt&&<span>Indexed/updated {readDate(r.updatedAt)}</span>}{r.detail&&<span>{r.detail}</span>}<Link to={`/scrape?url=${encodeURIComponent(r.url)}`}>Inspect page ↗</Link></div></article>)}</div>
                {maxPage>1&&<nav className="pagination" aria-label="Result pages"><button disabled={page===1} onClick={()=>goPage(page-1)}>← Previous</button><span>Page {page} of {maxPage}</span><button disabled={page===maxPage} onClick={()=>goPage(page+1)}>Next →</button></nav>}
            </div>
        </section>}
        <footer className="search-footer"><span>ScrapeWebsite · Public discovery workspace</span><span>Source availability varies · Search URLs may appear in browser history</span></footer>
    </div>;
}
