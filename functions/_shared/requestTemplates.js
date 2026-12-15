// Bounded, static description of simple explicit GET calls. Never executes code,
// infers credentials, guesses identifier values, or makes network requests.
const namePattern=/^[A-Za-z_][\w-]{0,63}$/;
const sensitive=/token|secret|password|passwd|authorization|credential|signature|session|api.?key|csrf|nonce|^key$|^sig$|^auth$|(?:user|account|customer|member|profile|patient|order)[_-]?id$/i;
export function parameterNameAllowed(name){return typeof name==='string'&&namePattern.test(name)&&!sensitive.test(name);}
export function templateRow(template,base,sourceUrl,parameters,validate,extra={}){
  if(typeof template!=='string'||template.includes('__sw_param_')||template.length>1800||parameters.length>20||!parameters.every(p=>parameterNameAllowed(p.name)))return null;
  const placeholders=[...template.matchAll(/\{([\w-]+)\}/g)].map(m=>m[1]);
  if(placeholders.some(n=>!parameters.some(p=>p.name===n&&p.location==='path'&&p.required)))return null;
  const marker=template.replace(/\{([\w-]+)\}/g,(_,n)=>`__sw_param_${n}__`);
  if(/[{}]/.test(marker))return null;
  const url=validate(marker,base);if(!url||!/^https?:/.test(url))return null;
  const normalized=url.replace(/__sw_param_([\w-]+)__/g,'{$1}');
  // Only path placeholders here. Query parameters are described separately.
  if(normalized.includes('?')||normalized.includes('#')||/\{/.test(normalized.split('/').slice(0,3).join('/')))return null;
  return {url, urlTemplate:normalized,parameters,requestComplete:!parameters.some(p=>p.required),sourceUrl,method:'GET',confidence:'medium',verification:'unverified',...extra};
}
// Recognize simple template literals in explicit GET call sites, not arbitrary
// literal strings. Unsupported expressions remain ordinary unverified references.
export function staticGetTemplates(code,base,sourceUrl,validate){
 const out=[];const text=String(code).slice(0,2_000_000);
 const call=/\b(fetch|axios\.get|\$\.getJSON)\s*\(\s*`([^`\n]{1,1500})`\s*\)/g;
 const expressions=[];
 // Simple, uniquely declared constant prefixes only. Ambiguous/repeated names
 // are deliberately ignored; this is not a scope-complete JS parser.
 const constants=new Map(),ambiguous=new Set();
 for(const m of text.matchAll(/\bconst\s+([A-Za-z_$][\w$]{0,63})\s*=\s*(["'])(https?:\/\/[^"'\s\\]{1,500}|\/(?!\/)[^"'\s\\]{0,500})\2\s*(?=[;,\n])/g)){
  if(constants.has(m[1])){ambiguous.add(m[1]);constants.delete(m[1]);}else if(!ambiguous.has(m[1])&&constants.size<200)constants.set(m[1],m[3]);
 }
 for(const m of text.matchAll(call)){expressions.push(m[2]);if(expressions.length>=60)break;}
 // Support direct quoted-string concatenations with plain variables or URL encoding.
 const atom=String.raw`(?:"[^"\\\n]{1,500}"|'[^'\\\n]{1,500}'|encodeURIComponent\(\s*[\w$]{1,64}\s*\)|[A-Za-z_$][\w$]{0,63})`;
 const concat=new RegExp(String.raw`\b(?:fetch|axios\.get|\$\.getJSON)\s*\(\s*(`+atom+String.raw`(?:\s*\+\s*`+atom+String.raw`){1,9})\s*\)`,'g');
 for(const m of text.matchAll(concat)){
  const pieces=m[1].match(new RegExp(atom,'g'))||[];
  if(!/^["']/.test(pieces[0]||'')&&!constants.has(pieces[0]))continue;
  expressions.push(pieces.map((x,i)=>/^["']/.test(x)?x.slice(1,-1):i===0&&constants.has(x)?constants.get(x):'${'+x+'}').join(''));
  if(expressions.length>=120)break;
 }
 for(let raw of expressions){
  raw=raw.replace(/^\$\{([\w$]+)\}/, (match,name)=>constants.get(name)||match);
  if(out.length>=60)break;
  if(!/^(?:https?:\/\/|\/(?!\/))/.test(raw)||!raw.includes('${'))continue;
  const params=[];let bad=false;const [path,...queryParts]=raw.split('?');
  const expr=/^\$\{\s*(?:encodeURIComponent\(\s*([\w$]+)\s*\)|([\w$]+))\s*\}$/;
  // Restrict variables to complete path segments; no hostname interpolation.
  const template=path.split('/').map(segment=>{
   if(!segment.includes('${'))return segment;
   const match=segment.match(expr),name=match?.[1]||match?.[2];
   if(!parameterNameAllowed(name)){bad=true;return segment;}
   if(!params.some(p=>p.name===name))params.push({name,location:'path',required:true,type:'string'});
   return `{${name}}`;
  }).join('/');
  if(queryParts.length>1)continue;
  for(const part of (queryParts[0]||'').split('&').filter(Boolean)){
   const [name,value,...rest]=part.split('='); const match=value?.match(expr);
   if(rest.length||!parameterNameAllowed(name)||params.some(p=>p.name===name)||value===undefined){bad=true;break;}
   if(match&&parameterNameAllowed(match[1]||match[2]))params.push({name,location:'query',required:true,type:'string',variable:match[1]||match[2]});
   else if(/^[\w.,~-]{1,80}$/.test(value))params.push({name,location:'query',required:false,type:'string',default:value});
   else {bad=true;break;}
  }
  if(bad||!params.length)continue;
  const row=templateRow(template,base,sourceUrl,params,validate,{evidence:'Inferred explicit GET template (static)',authentication:'unknown'});
  if(row)out.push(row);
 }
 return out;
}
