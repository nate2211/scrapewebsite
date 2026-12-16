import {safeReference,looksApi} from './deepDiscovery.js';
// Only references actually present in public markup or CSS. No URL probing.
export function resourceReferences(text,base,sourceUrl=base,cssOnly=false){
 const resources=[],styles=[],seen=new Set();
 const add=(raw,evidence,style=false)=>{
  const value=String(raw||'').trim().replace(/&amp;/gi,'&');
  if(!value||/^(?:#|data:|blob:|javascript:|mailto:)/i.test(value))return;
  const url=safeReference(value,base);if(!url||!/^https?:/.test(url))return;
  if(style&&new URL(url).origin===new URL(base).origin&&!styles.includes(url)&&styles.length<100)styles.push(url);
  const key=url+' '+evidence;if(seen.has(key)||resources.length>=2000)return;seen.add(key);
  resources.push({url,sourceUrl,evidence,method:'unknown',confidence:'medium',verification:'unverified',resourceType:style?'stylesheet':'asset'});
 };
 const scanCss=css=>{
  css=String(css).slice(0,2_000_000).replace(/\/\*[\s\S]*?\*\//g,'');
  for(const m of css.matchAll(/\burl\(\s*(?:"([^"\r\n]+)"|'([^'\r\n]+)'|([^\s)]+))\s*\)/gi))add(m[1]||m[2]||m[3],'CSS URL');
  for(const m of css.matchAll(/@import\s+(?:url\(\s*)?(?:"([^"\r\n]+)"|'([^'\r\n]+)'|([^\s;)]+))/gi))add(m[1]||m[2]||m[3],'CSS import',true);
 };
 const s=String(text||'').slice(0,2_000_000);
 if(cssOnly)scanCss(s);else{
  for(const m of s.matchAll(/<style\b[^>]*>([\s\S]*?)<\/style\s*>/gi))scanCss(m[1]);
  for(const m of s.replace(/<!--[^]*?-->|<script\b[^>]*>[^]*?<\/script\s*>/gi,'').matchAll(/<([a-z][\w:-]*)\b([^>]{0,12000})>/gi)){
   const attrs=Object.create(null);for(const a of m[2].matchAll(/([\w:-]+)\s*=\s*(?:"([^"]*)"|'([^']*)'|([^\s>]+))/g))attrs[a[1].toLowerCase()]=a[2]??a[3]??a[4];
   if(attrs.style)scanCss(attrs.style);
   if(m[1].toLowerCase()==='link'&&/\bstylesheet\b/i.test(attrs.rel||''))add(attrs.href,'HTML stylesheet',true);
   for(const key of ['srcset','data-srcset','imagesrcset'])if(attrs[key]&&!/\bdata:/i.test(attrs[key]))for(const entry of attrs[key].split(','))add(entry.trim().split(/\s+/)[0],'Responsive '+key);
   for(const [key,value] of Object.entries(attrs))if(/^(?:poster|data-src|data-url|data-endpoint|data-api|data-href)$/i.test(key)&&/^(?:https?:\/\/|\/|\.\.?\/)/i.test(value))add(value,'HTML '+key);
  }
 }
 return {resources,styles,candidates:resources.filter(r=>looksApi(r.url))};
}
