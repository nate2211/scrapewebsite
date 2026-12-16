import {staticGetTemplates} from './requestTemplates.js';
// Bounded discovery of references exposed by public pages. No downloaded code is executed.
const secret = /(?:^|[_-])(?:token|secret|password|passwd|credential|authorization|signature|session|api[_-]?key|jwt|csrf|nonce|sig|key)(?:$|[_-])/i;
export function safeReference(value, base) {
  if (typeof value !== 'string' || value.length > 4096 || /[{}<>\\\s]/.test(value) || /\$\{/.test(value)) return null;
  try {
    const u = new URL(value, base); const host=u.hostname.toLowerCase();
    if (!['https:','http:','wss:','ws:'].includes(u.protocol) || u.username || u.password || u.port || !host.includes('.') || /^(?:\d+\.){3}\d+$/.test(host) || /[:]|\.(?:internal|local|localhost|lan|home|test|invalid|onion|corp|intranet)$/.test(host)) return null;
    if ([...u.searchParams.keys()].some(k=>secret.test(k) || /^(?:accessToken|apiKey|auth|sessionid|x-amz-|x-goog-)/i.test(k))) return null;
    // Never collect obvious login, account-management or credential routes.
    if (/(?:^|\/)(?:admin|login|logout|signin|signup|oauth|auth|token|password|session|account|checkout|payment)(?:\/|$)/i.test(u.pathname)) return null;
    u.hash=''; return u.href;
  } catch {return null;}
}
export const looksApi = value => /(?:\/api(?:[/?]|$)|\/v\d+(?:[/?]|$)|\/graphql(?:[/?]|$)|\.json(?:[?#]|$)|\/wp-json(?:[/?]|$)|\/openapi(?:[./?]|$)|\/rest(?:[/?]|$)|\/rpc(?:[/?]|$)|\/feed(?:[/?]|$)|\/sitemap(?:[./?]|$)|\/odata(?:[/?]|$)|\/ajax(?:[/?]|$)|\/trpc(?:[/?]|$)|\/\.well-known\/)/i.test(value);
function unescapeText(s){return s.replace(/\\\//g,'/').replace(/\\u002f|\\x2f/gi,'/').replace(/\\u003a|\\x3a/gi,':').replace(/\\u0026|&amp;/gi,'&').replace(/&quot;|&#34;/gi,'"').replace(/&#39;|&apos;/gi,"'");}
export function mergeCandidates(...groups){
  const map=new Map(); const ranks={low:0,medium:1,high:2};
  const priority=row=>row?.documentedPublic?3:row?.urlTemplate?2:row?.method==='GET'?1:0;
  const input=groups.flatMap(group=>group||[]).sort((a,b)=>priority(b)-priority(a));
  for(const row of input){
    if(!row?.url)continue;const u=safeReference(row.url,row.sourceUrl);if(!u)continue;
    const method=String(row.method||'unknown').toUpperCase(); const normalized=method==='UNKNOWN'?'unknown':method;
    if(!['unknown','GET','HEAD','POST','PUT','PATCH','DELETE','WS','OPTIONS'].includes(normalized))continue;
    const key=normalized+' '+(row.urlTemplate?'template '+row.urlTemplate+' '+JSON.stringify((row.parameters||[]).map(p=>[p.location,p.name])):u);let old=map.get(key);
    const sourceUrl=safeReference(row.sourceUrl,u)||new URL(u).origin;const evidence={sourceUrl,evidence:String(row.evidence||'Reference').slice(0,180)};
    if(!old){if(map.size>=2000)continue;map.set(key,{...row,sourceUrl,url:u,method:normalized,verification:row.verification||'unverified',evidenceSources:[evidence,...(row.evidenceSources||[]).filter(x=>x.sourceUrl!==evidence.sourceUrl||x.evidence!==evidence.evidence).slice(0,7)]});continue;}
    if(old.evidenceSources.length<8&&!old.evidenceSources.some(x=>x.sourceUrl===evidence.sourceUrl&&x.evidence===evidence.evidence))old.evidenceSources.push(evidence);
    for(const extra of row.evidenceSources||[])if(old.evidenceSources.length<8&&!old.evidenceSources.some(x=>x.sourceUrl===extra.sourceUrl&&x.evidence===extra.evidence))old.evidenceSources.push(extra);
    if((ranks[row.confidence]??0)>(ranks[old.confidence]??0)){old.confidence=row.confidence;old.evidence=row.evidence;old.sourceUrl=sourceUrl;}
    if(row.documentedPublic)old.documentedPublic=true;
    if(row.urlTemplate&&(!old.urlTemplate||row.documentedPublic)){for(const field of ['urlTemplate','parameters','requestComplete','authentication'])old[field]=row[field];}
    if(row.verification==='observed'){old.verification='observed';for(const field of ['status','contentType','resourceType','disposition','durationMs','anonymousResponse','shape'])if(row[field]!=null)old[field]=row[field];}else if(row.verification==='attempted'&&old.verification!=='observed')old.verification='attempted';
  }
  // Merge unknown references into a single known method when unambiguous.
  const known=new Map();for(const row of map.values())if(row.method!=='unknown'&&!row.urlTemplate){const bucket=known.get(row.url)||[];bucket.push(row);known.set(row.url,bucket);}
  for(const [key,row] of map){if(row.method!=='unknown')continue;const matches=known.get(row.url)||[];if(matches.length===1){matches[0].evidenceSources.push(...row.evidenceSources.slice(0,Math.max(0,8-matches[0].evidenceSources.length)));map.delete(key);}}
  return [...map.values()];
}
export function deepReferences(source, base, sourceUrl=base, kind='script'){
  const out=[]; const seen=new Set(); const s=unescapeText(String(source).slice(0,2_000_000));
  const add=(raw,evidence,method='unknown',confidence='medium',force=false)=>{const url=safeReference(raw,base);if(!url||(!force&&!looksApi(url))||out.length>=600)return;const key=method+' '+url+' '+evidence;if(seen.has(key))return;seen.add(key);out.push({url,sourceUrl,evidence,method,confidence,verification:'unverified'});};
  // Constant-only expression evaluator: quoted strings, static templates, known simple constants, concatenation.
  // No eval, arbitrary property access, functions, or execution.
  const atom=String.raw`(?:"[^"\n\\]{0,1000}"|'[^'\n\\]{0,1000}'|\x60[^\x60\n\\]{0,1000}\x60|[A-Za-z_$][\w$]{0,60})`;
  const expr=atom+`(?:\\s*\\+\\s*${atom}){0,5}`;
  const constants=new Map();
  function resolve(input){let bits=input.match(new RegExp(atom,'g'))||[];if(!bits.length||bits.length>6)return null;let result='';for(const bit of bits){if(/^['"`]/.test(bit)){const inner=bit.slice(1,-1);let bad=false;const value=inner.replace(/\$\{([\w$]+)\}/g,(_,name)=>{if(!constants.has(name))bad=true;return constants.get(name)||'';});if(bad||value.includes('${'))return null;result+=value;}else{if(!constants.has(bit))return null;result+=constants.get(bit);}if(result.length>2048)return null;}return result;}
  const assignment=new RegExp(`\\bconst\\s+([\\w$]{1,60})\\s*=\\s*(${expr})\\s*(?=[;,\\n])`,'g');
  const declared=new Set();for(const m of s.matchAll(assignment)){if(constants.size>=300)break;if(declared.has(m[1])){constants.delete(m[1]);continue;}declared.add(m[1]);const value=resolve(m[2]);if(value!==null)constants.set(m[1],value);}
  const calls=new RegExp(`\\b(fetch|axios\\.get|axios\\.post|axios\\.put|axios\\.patch|axios\\.delete|\\$\\.getJSON|new\\s+WebSocket|new\\s+EventSource)\\s*\\(\\s*(${expr})\\s*(?=[,)])`,'g');
  for(const m of s.matchAll(calls)){const value=resolve(m[2]);if(value===null)continue;let method=m[1].includes('WebSocket')?'WS':m[1].startsWith('axios.')?m[1].split('.')[1].toUpperCase():m[1]==='fetch'?'unknown':'GET';if(m[1]==='fetch'){const tail=s.slice(m.index+m[0].length,m.index+m[0].length+300);method=tail.startsWith(')')?'GET':tail.match(/^,\s*\{[^}]*?\bmethod\s*:\s*['"](GET|POST|PUT|PATCH|DELETE|HEAD)['"]/i)?.[1]?.toUpperCase()||'unknown';}if(m[1].includes('WebSocket')&&value.startsWith('/')){try{const ws=new URL(value,base);ws.protocol=ws.protocol==='https:'?'wss:':'ws:';add(ws.href,'Constant WebSocket reference',method,'high',true);}catch{}}else add(value,'Constant '+m[1]+' call',method,'high',true);}
  const xhr=new RegExp(`\\.open\\s*\\(\\s*['"](GET|POST|PUT|PATCH|DELETE|HEAD)['"]\\s*,\\s*(${expr})\\s*(?=[,)])`,'gi');for(const m of s.matchAll(xhr)){const v=resolve(m[2]);if(v!==null)add(v,'Constant XHR reference',m[1].toUpperCase(),'high',true);}
  const urlCtor=new RegExp(`new\\s+URL\\s*\\(\\s*(${expr})\\s*,\\s*(?:location\\.origin|location\\.href|document\\.baseURI|window\\.location\\.origin)\\s*\\)`,'g');for(const m of s.matchAll(urlCtor)){const v=resolve(m[1]);if(v!==null)add(v,'Constant URL constructor');}
  for(const m of s.matchAll(/['"`]((?:https?:\/\/|wss?:\/\/|\/|\.\.?\/)[^'"`\s<>]{1,1800})['"`]/g))add(m[1],kind==='html'?'Embedded source reference':'Static script reference','unknown','low');
  if(kind==='html'){
    for(const m of s.matchAll(/\b(?:data-[\w:-]+|href|src|action|content)\s*=\s*(['"])([\s\S]{1,2048}?)\1/gi))add(m[2],'HTML attribute reference');
    for(const m of s.matchAll(/<script\b[^>]*>([\s\S]*?)<\/script\s*>/gi)){try{const json=JSON.parse(m[1]);for(const row of jsonReferences(json,base,sourceUrl))add(row.url,'Embedded JSON reference');}catch{/* ordinary script */}}
  }
  return mergeCandidates(staticGetTemplates(s,base,sourceUrl,safeReference),out);
}
export function jsonReferences(data,base,sourceUrl=base){const out=[];const stack=[{data,depth:0}];let count=0;while(stack.length&&count++<15000&&out.length<600){const {data:v,depth}=stack.pop();if(depth>12)continue;if(typeof v==='string'){const url=safeReference(v,base);if(url&&looksApi(url)&&/^(?:https?:\/\/|\/|\.\.?\/)/i.test(v))out.push({url,sourceUrl,evidence:'Public JSON reference',confidence:'medium',method:'unknown',verification:'unverified'});}else if(v&&typeof v==='object')for(const child of Object.values(v).slice(0,500))stack.push({data:child,depth:depth+1});}return mergeCandidates(out);}
export function linkedScripts(source, base){const found=[];const add=raw=>{const url=safeReference(raw,base);if(url&&new URL(url).origin===new URL(base).origin&&!found.includes(url)&&found.length<20)found.push(url);};for(const m of String(source).matchAll(/(?:\b(?:import|export)\s+(?:[^;\n]{0,150}?\sfrom\s*)?|\bimport\s*\(\s*)['"]((?:\/|\.\.?\/)[^'"\s]{1,500}\.(?:m?js)(?:\?[^'"\s]*)?)['"]/g)){add(m[1]);if(found.length>=20)break;}for(const m of String(source).matchAll(/\bserviceWorker\.register\s*\(\s*['"]((?:\/|\.\.?\/)[^'"\s]{1,500}\.js(?:\?[^'"\s]*)?)['"]/g)){add(m[1]);if(found.length>=20)break;}return found;}
export function sourceMapReference(code,base){const refs=[...String(code).matchAll(/(?:\/\/[@#]\s*sourceMappingURL\s*=\s*([^\s]+)|\/\*[@#]\s*sourceMappingURL\s*=\s*([^\s*]+)\s*\*\/)/g)];const raw=refs.at(-1)?.[1]||refs.at(-1)?.[2];if(!raw||! /^(?:https?:\/\/|\/|\.\.?\/|[\w.-]+\.map(?:\?|$))/i.test(raw))return null;const url=safeReference(raw,base);return url&&new URL(url).origin===new URL(base).origin?url:null;}
export function sourceMapCandidates(data,base,sourceUrl){if(!data||data.version!==3||!Array.isArray(data.sourcesContent))return [];let total=0;const rows=[];for(const text of data.sourcesContent.slice(0,25)){if(typeof text!=='string')continue;const bounded=text.slice(0,Math.min(100_000,300_000-total));total+=bounded.length;rows.push(...deepReferences(bounded,base,sourceUrl).map(x=>({...x,evidence:'Public source map: '+x.evidence})));if(total>=300_000)break;}return mergeCandidates(rows);}

// Only follow explicit, same-origin script and data assets, never guessed paths.
export function pageAssetReferences(html, base){
  const scripts=[], data=[], frames=[]; const origin=new URL(base).origin;
  const add=(list,raw)=>{const u=safeReference(raw,base);if(u&&new URL(u).origin===origin&&!list.includes(u)&&list.length<150)list.push(u);};
  for(const m of String(html).slice(0,2_000_000).matchAll(/<(script|link|iframe)\b([^>]{0,4000})>/gi)){
    const attrs=Object.create(null); for(const a of m[2].matchAll(/([\w:-]+)\s*=\s*(?:"([^"]*)"|'([^']*)'|([^\s>]+))/g))attrs[a[1].toLowerCase()]=a[2]??a[3]??a[4];
    const tag=m[1].toLowerCase(),rel=(attrs.rel||'').toLowerCase().split(/\s+/),type=attrs.type||'';
    if(tag==='script'&&attrs.src){if(/json/i.test(type))add(data,attrs.src);else add(scripts,attrs.src);}
    if(tag==='link'&&attrs.href){if(rel.includes('modulepreload')||rel.includes('preload')&&attrs.as==='script')add(scripts,attrs.href);else if(rel.includes('service-desc')&&/json/i.test(type)){add(data,attrs.href);const u=safeReference(attrs.href,base);const i=data.indexOf(u);if(i>0)data.unshift(...data.splice(i,1));}else if(rel.includes('manifest')||rel.includes('alternate')&&/json/i.test(type)||rel.includes('preload')&&attrs.as==='fetch'&&/json/i.test(type))add(data,attrs.href);}
    if(tag==='iframe'&&attrs.src)add(frames,attrs.src);
  }
  return {scripts,data,frames};
}
export function extraScriptReferences(code, base){
  const out=linkedScripts(code,base), origin=new URL(base).origin;
  const add=raw=>{if(!/^(?:https?:\/\/|\/|\.\.?\/|[\w.-]+\.m?js(?:\?|$))/i.test(raw))return;const u=safeReference(raw,base);if(u&&new URL(u).origin===origin&&!out.includes(u)&&out.length<100)out.push(u);};
  for(const m of String(code).slice(0,2_000_000).matchAll(/['"]((?:https?:\/\/|\/|\.\.?\/|[\w.-]+\.m?js)[^'"\s<>]{0,500}\.m?js(?:\?[^'"\s<>]{0,200})?|[\w.-]+\.m?js(?:\?[^'"\s<>]{0,200})?)['"]/gi))add(m[1]);
  return out;
}
export function markupCoverage(html){
  const text=String(html).slice(0,2_000_000);
  return {declarativeOpenShadowTemplates:[...text.matchAll(/<template\b[^>]*\bshadowrootmode\s*=\s*(?:"open"|'open'|open\b)/gi)].length,templates:[...text.matchAll(/<template\b/gi)].length,embeddedJsonBlocks:[...text.matchAll(/<script\b[^>]*\btype\s*=\s*["'][^"']*json[^"']*["']/gi)].length};
}
