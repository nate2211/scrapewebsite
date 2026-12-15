import {safeReference} from './deepDiscovery.js';
import {parameterNameAllowed,templateRow} from './requestTemplates.js';

// Public API documentation is evidence of intended access, unlike a script reference.
// Concrete and parameterized GET operations with anonymous security are surfaced.
// No guessed routes, credentials or API execution here.
function localComponent(spec,value,section){
  if(!value||typeof value!=='object')return null;
  if(!value.$ref)return value;
  const prefix='#/components/'+section+'/';
  if(typeof value.$ref!=='string'||!value.$ref.startsWith(prefix))return null;
  const name=value.$ref.slice(prefix.length);
  if(!/^[\w.-]{1,100}$/.test(name)||!Object.prototype.hasOwnProperty.call(spec.components?.[section]||{},name))return null;
  const resolved=spec.components[section][name];
  return resolved&&typeof resolved==='object'&&!resolved.$ref?resolved:null;
}
export function documentedGets(spec, sourceUrl) {
  if (!spec || typeof spec !== 'object' || typeof spec.openapi !== 'string' || !spec.openapi.startsWith('3.') || !spec.paths || typeof spec.paths !== 'object') return [];
  const rows=[];
  for (const [path,item] of Object.entries(spec.paths).slice(0,300)) {
    const op=item?.get;
    if (!op || typeof op !== 'object' || item.$ref || op.$ref || op.deprecated || !/^\/(?!\/)/.test(path) || /[?#]/.test(path)) continue;
    const security=op.security??spec.security;
    if (security!==undefined && (!Array.isArray(security) || (security.length && !security.some(s=>s && typeof s==='object' && !Array.isArray(s) && Object.keys(s).length===0)))) continue;
    const rawParameters=[...(Array.isArray(item.parameters)?item.parameters:[]),...(Array.isArray(op.parameters)?op.parameters:[])].map(p=>localComponent(spec,p,'parameters'));
    if (rawParameters.some(p=>!p || p.$ref || !['path','query'].includes(p.in) || !parameterNameAllowed(p.name)) || op.requestBody) continue;
    const parameters=[];let unsupported=false;
    for(const p of new Map(rawParameters.map(p=>[p.in+':'+p.name,p])).values()){
      const schema=localComponent(spec,p.schema,'schemas');
      const type=schema?.type;
      if(!['string','integer','number','boolean'].includes(type)||p.content||p.allowReserved||p.style&&p.style!==(p.in==='path'?'simple':'form')){unsupported=true;break;}
      if(p.in==='path'&&(!p.required||!path.includes('{'+p.name+'}'))){unsupported=true;break;}
      if(parameters.some(x=>x.name===p.name)){unsupported=true;break;}
      const parameter={name:p.name,location:p.in,required:p.in==='path'||p.required===true,type};
      if(p.description)parameter.description=String(p.description).slice(0,240);
      const example=p.example??schema.example;if(['string','number','boolean'].includes(typeof example)&&String(example).length<=160)parameter.example=example;
      const d=schema.default;if(['string','number','boolean'].includes(typeof d)&&String(d).length<=160)parameter.default=d;
      parameters.push(parameter);
    }
    if(unsupported||[...path.matchAll(/\{([\w-]+)\}/g)].some(m=>!parameters.some(p=>p.location==='path'&&p.name===m[1])))continue;
    const servers=op.servers??item.servers??spec.servers??[{url:'/'}];
    if (!Array.isArray(servers)) continue;
    for (const server of servers.slice(0,3)) {
      if (typeof server?.url!=='string' || /[{}?#]/.test(server.url)) continue;
      try {
        const root=new URL(server.url,sourceUrl);
        if (root.origin!==new URL(sourceUrl).origin) continue;
        const full=root.href.replace(/\/$/,'')+path;
        if(parameters.length||/[{}]/.test(path)){
          const row=templateRow(full,sourceUrl,sourceUrl,parameters,safeReference,{evidence:'Published OpenAPI: anonymous GET',confidence:'high',documentedPublic:true,authentication:'documented-anonymous'});
          if(row)rows.push(row);
          if(rows.length>=100)return rows;
          continue;
        }
        const url=safeReference(full,sourceUrl);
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
