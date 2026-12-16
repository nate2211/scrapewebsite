// Import metadata only. No cookies, headers, bodies, storage, or query values retained.
const api=/\/(?:api|v\d+|graphql|wp-json|rest|rpc|feed|ajax|odata|trpc)(?:[/?]|$)|\.json(?:[?#]|$)/i;
export function cleanCaptureUrl(raw,base){
  if(typeof raw!=='string'||raw.length>4096)return null;
  try{const u=new URL(raw,base);if(!/^(https?|wss?):$/.test(u.protocol)||u.username||u.password||!u.hostname.includes('.')||u.port||/^(?:\d+\.){3}\d+$/.test(u.hostname)||/[:]|\.(?:local|internal|localhost|lan|home|test|invalid|onion|corp|intranet)$/.test(u.hostname)||/(?:^|\/)(?:admin|login|logout|signin|signup|oauth|auth|token|password|session|account|checkout|payment)(?:\/|$)/i.test(u.pathname))return null;
    u.search='';u.hash='';return u.href;
  }catch{return null;}
}
export function normalizeCapture(report){
  const rows=[],seen=new Set(), isHar=Array.isArray(report?.log?.entries);
  const source=isHar?report.log.entries:report?.candidates;
  if(!Array.isArray(source))throw new Error('Choose a HAR or a browser observation JSON file.');
  for(const item of source.slice(0,10000)){
    const raw=isHar?item?.request?.url:item?.url, url=cleanCaptureUrl(raw);if(!url)continue;
    const type=String(isHar?item._resourceType||'':item.resourceType||'').toLowerCase().slice(0,35);
    const mime=String(isHar?item.response?.content?.mimeType||'':item.contentType||'').split(';')[0].slice(0,80);
    if(isHar&&!api.test(url)&&!['xhr','fetch','websocket','eventsource'].includes(type)&&!/json|event-stream/i.test(mime))continue;
    const method=String(isHar?item.request?.method||'unknown':item.method||'unknown').toUpperCase();if(!['GET','HEAD','POST','PUT','PATCH','DELETE','OPTIONS','WS','UNKNOWN'].includes(method))continue;
    const verification=isHar||item.verification==='observed'?'observed':item.verification==='attempted'?'attempted':'unverified';
    const key=method+' '+url+' '+verification;if(seen.has(key))continue;seen.add(key);
    const status=Number(isHar?item.response?.status:item.status), duration=Number(isHar?item.time:item.durationMs);
    const labels=new Set(['Dynamic fetch','Dynamic XHR','Cache inventory','Accessible CSS rule']);const evidence=isHar?'Imported HAR request':labels.has(item.evidence)?item.evidence:verification==='observed'?'Browser Resource Timing':'Browser DOM reference';
    const queryParameters=(isHar?(()=>{try{return [...new URL(raw).searchParams.keys()];}catch{return [];}})():Array.isArray(item.queryParameters)?item.queryParameters:[]).filter(k=>typeof k==='string'&&/^[\w.-]{1,64}$/.test(k)&&!/token|secret|password|authorization|credential|signature|session|api.?key|^key$|^sig$|csrf|nonce/i.test(k)).slice(0,30);
    const queryValuesOmitted=Boolean(item.queryValuesOmitted||String(raw).includes('?')); 
    rows.push({url,method:method==='UNKNOWN'?'unknown':method,sourceUrl:cleanCaptureUrl(item.sourceUrl)||new URL(url).origin,evidence,verification,confidence:verification==='observed'?'high':'medium',resourceType:type,contentType:mime,queryParameters,queryValuesOmitted,...(queryValuesOmitted||evidence==='Cache inventory'||type==='asset'?{category:'other'}:{}),...(Number.isInteger(status)&&status>=100&&status<=599?{status}:{}),...(Number.isFinite(duration)&&duration>=0?{durationMs:Math.round(duration)}:{})});if(rows.length>=5000)break;
  }
  return {candidates:rows,coverage:{source:isHar?'HAR import':'Browser-local observation',fullInterception:false,fetchHook:report?.coverage?.fetchHook===true,xhrHook:report?.coverage?.xhrHook===true,cacheRead:report?.coverage?.cacheRead===true,cacheKeys:Math.min(5000,Math.max(0,Number(report?.coverage?.cacheKeys)||0)),shadows:Math.min(60000,Math.max(0,Number(report?.coverage?.shadows)||0)),frames:Math.min(60000,Math.max(0,Number(report?.coverage?.frames)||0))},warnings:['Query values, headers, bodies and cookies are not retained. Imported evidence is not independently verified.']};
}
