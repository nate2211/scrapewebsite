// Build a URL only from explicitly supplied values for a discovered definition.
// No request is sent here. The backend revalidates the final URL.
export function buildRequestTemplate(candidate,values={}){
  if(!candidate?.urlTemplate||candidate.method!=='GET')throw new Error('Select a GET request definition.');
  let template=candidate.urlTemplate;
  const params=new URLSearchParams();
  for(const p of candidate.parameters||[]){
    const raw=values[p.name]??''; const value=String(raw).trim();
    if(!value){if(p.required)throw new Error(`${p.name} is required.`);continue;}
    if(value.length>500)throw new Error(`${p.name} is too long.`);
    if(p.type==='integer'&&!/^-?\d+$/.test(value))throw new Error(`${p.name} must be an integer.`);
    if(p.type==='number'&&!Number.isFinite(Number(value)))throw new Error(`${p.name} must be numeric.`);
    if(p.type==='boolean'&&!['true','false'].includes(value))throw new Error(`${p.name} must be true or false.`);
    if(p.location==='path'){
      if(value==='.'||value==='..'||/[\\/]/.test(value))throw new Error(`${p.name} must be a single path value.`);
      template=template.split('{'+p.name+'}').join(encodeURIComponent(value));
    }else if(p.location==='query')params.set(p.name,value);
  }
  if(/[{}]|__sw_param_/.test(template))throw new Error('Unresolved URL parameters.');
  const url=new URL(template);
  if(!['http:','https:'].includes(url.protocol)||url.username||url.password)throw new Error('Invalid public URL.');
  for(const [key,value] of params)url.searchParams.set(key,value);
  return url.href;
}
