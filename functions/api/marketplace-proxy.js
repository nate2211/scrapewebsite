import { GET, POST } from '../_shared/resale-marketplace-v32/api/market-search/route.js';

const SERVICE='scrapewebsite-marketplace-proxy';
const json=(data,status=200,headers={})=>Response.json({service:SERVICE,version:'3.2.0',...data},{status,headers:{'Cache-Control':'no-store','X-Content-Type-Options':'nosniff',...headers}});
const providerKey=env=>env.MARKETPLACE_PROXY_TOKEN?String(env.RML_DEPOP_AUTHORIZED_API_KEY||'').trim():'';
const authorized=(request,env)=>!env.MARKETPLACE_PROXY_TOKEN || request.headers.get('Authorization')===`Bearer ${env.MARKETPLACE_PROXY_TOKEN}`;
// Only trusted server clients should have the optional token. No arbitrary URL,
// headers or cookies can be supplied to marketplace upstreams.
export async function onRequestOptions(){return new Response(null,{status:204,headers:{Allow:'GET, POST, OPTIONS','Cache-Control':'no-store'}});}
export async function onRequestGet({request,env={}}){
  if(!authorized(request,env))return json({ok:false,error:'Unauthorized'},401);
  return GET(providerKey(env));
}
export async function onRequestPost({request,env={}}){
  if(!authorized(request,env))return json({ok:false,error:'Unauthorized'},401);
  if(!(request.headers.get('Content-Type')||'').toLowerCase().includes('application/json'))return json({ok:false,error:'Expected application/json'},415);
  try{return await POST(request,providerKey(env));}
  catch{return json({ok:false,state:'internal_error',error:'Marketplace proxy failed. Retry the same continuation.'},500);}
}
