import test from 'node:test';
import assert from 'node:assert/strict';
import {documentedGets,referenceCategory,classifyAnonymousResponse,publicDataLinks} from '../functions/_shared/publicApiDiscovery.js';
import {inspectPage} from '../functions/_shared/publicWeb.js';
const base='https://example.com/docs/openapi.json';
test('OpenAPI enumerates only concrete documented anonymous GET operations without required parameters',()=>{
 const spec={openapi:'3.1.0',servers:[{url:'/v2'}],security:[{bearer:[]}],paths:{'/products':{get:{security:[]}},'/feed':{get:{security:[{key:[]},{}]}},'/private':{get:{}},'/orders':{post:{security:[]}},'/items/{id}':{get:{security:[]}},'/search':{get:{security:[],parameters:[{in:'query',name:'q',required:true}]}},'/external':{get:{security:[],servers:[{url:'https://other.com'}]}},'/admin':{get:{security:[]}},'/ref':{get:{$ref:'#/foo'}}}};
 assert.deepEqual(documentedGets(spec,base).map(x=>x.url),['https://example.com/v2/products','https://example.com/v2/feed']);
 assert.equal(documentedGets(spec,base)[0].documentedPublic,true);
});
test('metadata and POST are not data GET candidates',()=>{assert.equal(referenceCategory({url:'https://example.com/manifest.json',method:'GET'}),'metadata');assert.equal(referenceCategory({url:'https://example.com/v1/features',method:'POST'}),'non-get');});
test('classifies response outcomes rather than assuming every 200 is an API',()=>{
 const ok={status:200,upstreamOk:true,kind:'json',jsonValid:true,finalUrl:'https://example.com/data',jsonData:{items:[]}};
 assert.equal(classifyAnonymousResponse(ok),'anonymous-json');
 for(const [patch,expected] of [[{status:401,upstreamOk:false},'access-denied'],[{status:403,upstreamOk:false},'access-denied'],[{status:429,upstreamOk:false},'rate-limited'],[{kind:'html',jsonValid:false},'html-not-json'],[{truncated:true},'truncated'],[{jsonValid:false},'not-valid-json'],[{jsonData:{error:'authentication required'}},'json-error'],[{finalUrl:'https://example.com/manifest.json'},'metadata-json']])assert.equal(classifyAnonymousResponse({...ok,...patch}),expected);
});
test('explicit JSON data links do not require API in the URL',()=>{const rows=publicDataLinks('<link rel="alternate" type="application/json" href="/catalog"><a type="application/json" href="/inventory">JSON</a><link rel="manifest" type="application/json" href="/manifest.json"><a type="application/json" href="https://else.com/data">External</a>',base);assert.deepEqual(rows.map(x=>x.url),['https://example.com/catalog','https://example.com/inventory']);});
test('static scanner follows a linked API document but does not automatically probe the operations',async()=>{
 const calls=[];const spec={openapi:'3.0.3',paths:{'/products':{get:{security:[]}},'/private':{get:{security:[{key:[]}]}}}};
 const r=await inspectPage({get:async u=>{calls.push(u);return calls.length===1?{kind:'html',upstreamOk:true,status:200,finalUrl:u,text:'<link rel="service-desc" type="application/vnd.oai.openapi+json" href="/openapi.json"><script>fetch("/v1/features",{method:"POST"})</script>'}:{kind:'json',upstreamOk:true,status:200,finalUrl:u,text:JSON.stringify(spec),jsonData:spec,jsonValid:true};}},'https://example.com/',true,true);
 assert.deepEqual(calls,['https://example.com/','https://example.com/openapi.json']);assert.equal(r.candidates[0].url,'https://example.com/products');assert.equal(r.candidates[0].category,'documented-get');assert.ok(!r.candidates.some(x=>x.url.endsWith('/private')));
});
