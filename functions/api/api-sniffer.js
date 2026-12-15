import {input,publicUrl,reply,WebError} from '../_shared/publicWeb.js';
import {mergeCandidates,deepReferences} from '../_shared/deepDiscovery.js';
import {onRequestPost as render} from './browser-render.js';
// Browser rendering executes site JavaScript. Explicit operator opt-in, exact owned hosts,
// Cloudflare managed browser isolation. Configure Cloudflare Access/rate limits separately.
export async function onRequestPost(context){
  try{
    const body=await input(context),env=context.env||{};
    const hosts=String(env.BROWSER_SNIFFER_HOSTS||'').split(',').map(x=>x.trim().toLowerCase()).filter(Boolean);
    if(!hosts.length)throw new WebError('Rendered sniffer is disabled. Configure BROWSER_SNIFFER_HOSTS with your authorized hostnames.',503);
    const url=publicUrl(body.url,env,new URL(context.request.url).hostname);
    if(!hosts.includes(url.hostname)||url.protocol!=='https:')throw new WebError('Rendered sniffer requires an authorized HTTPS host.',403);
    const request=new Request(context.request.url,{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({url:url.href,includeScreenshot:false,fullPageScreenshot:false,waitUntil:'domcontentloaded',timeoutMs:18000,viewport:{width:800,height:600}})});
    const upstream=await render({...context,request});const data=await upstream.json();
    if(!data.ok)throw new WebError(data.error||'Browser rendering failed.',upstream.status);
    const r=data.rendered||{};const final=publicUrl(r.finalUrl||url.href,env,new URL(context.request.url).hostname);
    if(!hosts.includes(final.hostname))throw new WebError('Rendered page redirected outside the approved hosts.',403);
    if(r.challengeDetected)return reply({ok:true,version:'4.0.0',candidates:[],coverage:{fullInterception:false},warnings:['Access challenge detected. No further analysis performed.']});
    const advanced=r.advancedDiscovery;
    const rows=mergeCandidates(advanced?.candidates||[],deepReferences(String(r.html||''),final.href,final.href,'html'));
    return reply({ok:true,version:'4.0.0',finalUrl:final.href,candidates:rows,coverage:advanced?.coverage||{fullInterception:false,resourceTiming:false},warnings:[...(data.warnings||[]),...(!advanced?['Rendered instrumentation marker missing; only returned HTML was analyzed.']:[])],usage:data.usage});
  }catch(e){return reply({ok:false,error:e.message||'Rendered sniffer failed.'},e.status||400);}
}
