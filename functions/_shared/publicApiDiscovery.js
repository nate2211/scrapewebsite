import {safeReference} from './deepDiscovery.js';

// Public API documentation is evidence of intended access, unlike a script reference.
// Only concrete GET operations with explicitly anonymous security and no required
// inputs are surfaced. No guessed routes, credentials or API execution here.
export function documentedGets(spec, sourceUrl) {
  if (!spec || typeof spec !== 'object' || typeof spec.openapi !== 'string' || !spec.openapi.startsWith('3.') || !spec.paths || typeof spec.paths !== 'object') return [];
  const rows=[];
  for (const [path,item] of Object.entries(spec.paths).slice(0,300)) {
    const op=item?.get;
    if (!op || typeof op !== 'object' || item.$ref || op.$ref || op.deprecated || !/^\/(?!\/)/.test(path) || /[{}?#]/.test(path)) continue;
    const security=op.security??spec.security;
    if (security!==undefined && (!Array.isArray(security) || (security.length && !security.some(s=>s && typeof s==='object' && !Array.isArray(s) && Object.keys(s).length===0)))) continue;
    const parameters=[...(Array.isArray(item.parameters)?item.parameters:[]),...(Array.isArray(op.parameters)?op.parameters:[])];
    if (parameters.some(p=>!p || p.$ref || p.required || p.in==='header' || p.in==='cookie') || op.requestBody) continue;
    const servers=op.servers??item.servers??spec.servers??[{url:'/'}];
    if (!Array.isArray(servers)) continue;
    for (const server of servers.slice(0,3)) {
      if (typeof server?.url!=='string' || /[{}?#]/.test(server.url)) continue;
      try {
        const root=new URL(server.url,sourceUrl);
        if (root.origin!==new URL(sourceUrl).origin) continue;
        const url=safeReference(root.href.replace(/\/$/,'')+path,sourceUrl);
        if (!url || !/^https?:/.test(url)) continue;
        rows.push({url,sourceUrl,method:'GET',evidence:'Published OpenAPI: anonymous GET',confidence:'high',verification:'unverified',documentedPublic:true});
      } catch { /* ignore invalid documentation */ }
      if(rows.length>=100)return rows;
    }
  }
  return rows;
}
export function referenceCategory(row) {
  let path='';try{path=new URL(row.url).pathname;}catch{return 'other';}
  if (/(?:^|\/)(?:manifest(?:\.webmanifest|\.json)?|asset-manifest\.json|package\.json|openapi(?:\.json)?|swagger(?:\.json)?|robots\.txt|sitemap(?:\.xml)?)(?:$|\/)/i.test(path) || /\.(?:webmanifest|js|mjs|map|css)$/i.test(path)) return 'metadata';
  if (row.method!=='GET') return row.method==='unknown'?'unknown':'non-get';
  return row.documentedPublic?'documented-get':'get-reference';
}
export function classifyAnonymousResponse(page) {
  const status=page.status;
  if(status===401||status===403||status===407)return 'access-denied';
  if(status===429)return 'rate-limited';
  if(!page.upstreamOk)return 'http-error';
  if(page.truncated)return 'truncated';
  if(page.kind==='html')return 'html-not-json';
  if(!page.jsonValid)return 'not-valid-json';
  const data=page.jsonData;
  if(data && typeof data==='object' && !Array.isArray(data)) {
    if(data.openapi||data.swagger||(data.icons && (data.start_url||data.display||data.name)))return 'metadata-json';
    if(data.error || (Array.isArray(data.errors)&&data.errors.length) || data.success===false || data.ok===false)return 'json-error';
  }
  if(referenceCategory({url:page.finalUrl,method:'GET'})==='metadata')return 'metadata-json';
  return 'anonymous-json';
}

// Explicit typed links are more useful than guessing from the URL spelling.
export function publicDataLinks(html,base,sourceUrl=base){
  const rows=[];
  for(const match of String(html).slice(0,2_000_000).matchAll(/<(a|link)\b([^>]{0,4000})>/gi)){
    const attrs=Object.create(null);
    for(const a of match[2].matchAll(/([\w:-]+)\s*=\s*(?:"([^"]*)"|'([^']*)'|([^\s>]+))/g))attrs[a[1].toLowerCase()]=a[2]??a[3]??a[4];
    if(!attrs.href||!/^(?:application\/(?:[\w.+-]*\+json|json))(?:\s*;|$)/i.test(attrs.type||''))continue;
    const rel=(attrs.rel||'').toLowerCase().split(/\s+/);
    if(rel.includes('manifest')||rel.includes('service-desc'))continue;
    if(match[1].toLowerCase()==='link'&&!rel.includes('alternate'))continue;
    const url=safeReference(attrs.href.replace(/&amp;/g,'&'),base);
    if(url&&/^https?:/.test(url)&&new URL(url).origin===new URL(sourceUrl).origin)rows.push({url,sourceUrl,method:'GET',evidence:'Explicit JSON data link',confidence:'high',verification:'unverified'});
    if(rows.length>=100)break;
  }
  return rows;
}

// Mine published HTTP Link relations, not cookies, authentication headers or guessed paths.
export function publishedHeaderLinks(headers,base){
 const rows=[],assets=[];
 for(const m of String(headers?.link||'').slice(0,16000).matchAll(/<([^>]+)>\s*;([^,]*)/g)){
  const attrs=Object.create(null);for(const a of m[2].matchAll(/([\w-]+)\s*=\s*(?:"([^"]*)"|([^;\s]+))/g))attrs[a[1].toLowerCase()]=a[2]??a[3];
  const u=safeReference(m[1],base);if(!u||new URL(u).origin!==new URL(base).origin)continue;
  const rel=(attrs.rel||'').toLowerCase().split(/\s+/);if(!/json/i.test(attrs.type||''))continue;
  if(rel.includes('service-desc')||rel.includes('alternate'))assets.push(u);
  if(rel.includes('alternate'))rows.push({url:u,sourceUrl:base,method:'GET',evidence:'HTTP Link: published JSON alternate',confidence:'high',verification:'unverified'});
 }
 return {rows,assets:[...new Set(assets)].slice(0,10)};
}
// Describe the shape of public responses without retaining extra record contents.
export function jsonShape(data){
 if(Array.isArray(data))return {type:'array',count:data.length,fields:data[0]&&typeof data[0]==='object'?Object.keys(data[0]).slice(0,25):[]};
 if(data&&typeof data==='object')return {type:'object',fields:Object.keys(data).slice(0,25),arrays:Object.entries(data).filter(([,v])=>Array.isArray(v)).slice(0,10).map(([key,v])=>({key,count:v.length}))};
 return {type:data===null?'null':typeof data};
}
