import test from 'node:test';
import assert from 'node:assert/strict';
import {documentedGets} from '../functions/_shared/publicApiDiscovery.js';
import {deepReferences,mergeCandidates} from '../functions/_shared/deepDiscovery.js';
import {buildRequestTemplate} from '../src/utils/requestTemplate.mjs';
import {publicUrl,inspectPage} from '../functions/_shared/publicWeb.js';
const base='https://example.com/';
const spec={openapi:'3.1.0',paths:{'/items/{identifier}':{get:{parameters:[{name:'identifier',in:'path',required:true,schema:{type:'string'}},{name:'size',in:'query',schema:{type:'integer',default:6}}]}},'/search':{get:{parameters:[{name:'q',in:'query',required:true,schema:{type:'string'}}]}}}};
test('documented GET definitions retain required identifiers and optional defaults',()=>{
 const [row,search]=documentedGets(spec,base);assert.equal(row.urlTemplate,'https://example.com/items/{identifier}');assert.equal(row.requestComplete,false);assert.equal(row.parameters[1].default,6);assert.equal(search.parameters[0].required,true);assert.equal(buildRequestTemplate(row,{identifier:'public item',size:6}),'https://example.com/items/public%20item?size=6');assert.equal(buildRequestTemplate(search,{q:'red & blue'}),'https://example.com/search?q=red+%26+blue');
});
test('static templates recover direct dynamic path and query names without guessing values',()=>{
 const rows=deepReferences('fetch(`/api/items/${encodeURIComponent(identifier)}?size=${size}`)',base);const r=rows.find(x=>x.urlTemplate);assert.ok(r);assert.equal(r.urlTemplate,'https://example.com/api/items/{identifier}');assert.equal(r.authentication,'unknown');assert.deepEqual(r.parameters.map(p=>p.name),['identifier','size']);assert.throws(()=>buildRequestTemplate(r,{identifier:'public'}),/size is required/);
});
test('direct concatenated GET expressions and fixed query defaults',()=>{
 const r=deepReferences('axios.get("/api/items/"+encodeURIComponent(identifier)+"?size=6")',base).find(x=>x.urlTemplate);assert.ok(r);assert.equal(r.parameters[1].default,'6');assert.equal(buildRequestTemplate(r,{identifier:'public',size:6}),'https://example.com/api/items/public?size=6');
});
test('no template for sensitive or non-GET references, dynamic host or unresolved expression',()=>{
 for(const code of ['fetch(`/api/items/${token}`)','fetch(`/api/items/${id}?api_key=${k}`)','fetch(`https://${host}/api/${id}`)','axios.post(`/api/items/${id}`)','fetch(`/api/items/${id}`,{method:"POST"})','fetch(`/api/items/${f(id)}`)'])assert.ok(!deepReferences(code,base).some(r=>r.urlTemplate),code);
});
test('template placeholder and missing or invalid values cannot be sent',()=>{
 const [r]=documentedGets(spec,base);assert.throws(()=>publicUrl(r.url));assert.throws(()=>buildRequestTemplate(r,{}),/identifier is required/);assert.throws(()=>buildRequestTemplate(r,{identifier:'../admin'}),/single path/);assert.throws(()=>buildRequestTemplate(r,{identifier:'item',size:'six'}),/integer/);
});
test('documented security and unsupported parameters remain excluded',()=>{
 const paths={'/x':{get:{security:[{bearer:[]}]}},'/y':{get:{parameters:[{name:'token',in:'query',schema:{type:'string'}}]}},'/z':{get:{parameters:[{name:'id',in:'header',schema:{type:'string'}}]}},'/w/{id}':{get:{}}};assert.deepEqual(documentedGets({openapi:'3.1.0',paths},base),[]);
});
test('template metadata survives evidence merging and full inspection does not fetch operation URLs',async()=>{
 const calls=[];const result=await inspectPage({get:async u=>{calls.push(u);return calls.length===1?{kind:'html',status:200,upstreamOk:true,finalUrl:u,text:'<link rel="service-desc" type="application/json" href="/openapi.json">'}:{kind:'json',status:200,upstreamOk:true,finalUrl:u,text:JSON.stringify(spec),jsonValid:true,jsonData:spec};}},base,true,true);
 assert.equal(calls.length,2);assert.ok(result.candidates.some(c=>c.urlTemplate&&c.documentedPublic));const r=result.candidates.find(c=>c.urlTemplate);assert.equal(mergeCandidates([r],[r])[0].parameters.length,r.parameters.length);
});
test('local OpenAPI component references and examples, without external resolution',()=>{
 const spec={openapi:'3.0.3',components:{parameters:{Identifier:{name:'identifier',in:'path',required:true,schema:{$ref:'#/components/schemas/Identifier'}}},schemas:{Identifier:{type:'string',example:'sample-public-item'}}},paths:{'/items/{identifier}':{get:{parameters:[{$ref:'#/components/parameters/Identifier'}]}},'/other':{get:{parameters:[{$ref:'https://other.com/params.json'}]}}}};
 const rows=documentedGets(spec,base);assert.equal(rows.length,1);assert.equal(rows[0].parameters[0].example,'sample-public-item');assert.throws(()=>buildRequestTemplate(rows[0],{}),/required/);
});
test('unique static base prefixes are recognized without guessing path values',()=>{
 const code='const BASE="https://public.example.com/v1/items"; fetch(BASE+"/"+encodeURIComponent(identifier)+"?size="+size);';
 const r=deepReferences(code,base).find(x=>x.urlTemplate);assert.ok(r);assert.equal(r.urlTemplate,'https://public.example.com/v1/items/{identifier}');assert.equal(r.authentication,'unknown');
});
test('documented parameterized definitions survive saturated low-confidence candidate lists',()=>{
 const refs=Array.from({length:300},(_,i)=>({url:`https://example.com/api/ref${i}`,sourceUrl:base,method:'unknown',confidence:'low'}));
 const [r]=documentedGets(spec,base);assert.ok(mergeCandidates(refs,[r]).some(x=>x.urlTemplate===r.urlTemplate));
});
