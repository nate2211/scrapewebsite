import test from 'node:test';import assert from 'node:assert/strict';import {normalizeCapture} from '../src/utils/captureImport.mjs';import {observationScript,collectRenderedReferences} from '../src/utils/pageObservation.mjs';
test('HAR retains method and status, discards query strings, cookies, headers and bodies',()=>{const report=normalizeCapture({log:{entries:[{request:{url:'https://example.com/api/data?token=secret&limit=5',method:'GET',headers:[{name:'Authorization',value:'private'}],cookies:[{name:'x',value:'private'}]},response:{status:200,content:{mimeType:'application/json',text:'private'}},time:12.4,_resourceType:'xhr'},{request:{url:'https://example.com/img.png',method:'GET'},response:{status:200,content:{mimeType:'image/png'}}}]}});assert.equal(report.candidates.length,1);const r=report.candidates[0];assert.equal(r.url,'https://example.com/api/data');assert.equal(r.status,200);assert.equal(r.method,'GET');assert.equal(r.verification,'observed');assert.doesNotMatch(JSON.stringify(report),/secret|private|limit=5/);});
test('capture sanitization rejects local and privileged URLs and ignores arbitrary evidence fields',()=>{const r=normalizeCapture({candidates:[{url:'http://127.0.0.1/api',method:'GET'},{url:'https://example.com/api/admin',method:'GET'},{url:'https://example.com/api/public?x=private',method:'unknown',verification:'unverified',evidence:'private',secret:'private'}]});assert.equal(r.candidates.length,1);assert.equal(r.candidates[0].url,'https://example.com/api/public');assert.doesNotMatch(JSON.stringify(r),/private/);});
test('downloadable observer is valid standalone JS and does not upload data',()=>{const source=observationScript();assert.doesNotThrow(()=>new Function(source));assert.doesNotMatch(source,/\bfetch\s*\(|XMLHttpRequest\s*\(|sendBeacon\s*\(/);});
test('browser observer walks open shadow roots and records current document timing',()=>{
 const leaf={tagName:'DIV',getAttributeNames:()=>['data-endpoint'],getAttribute:()=>'/api/shadow',childNodes:[]};
 const shadow={querySelectorAll:()=>[leaf]};const host={tagName:'CUSTOM-ELEMENT',getAttributeNames:()=>[],childNodes:[],shadowRoot:shadow};
 const doc={baseURI:'https://example.com/',querySelectorAll:()=>[host]};
 const win={performance:{getEntriesByType:()=>[{name:'https://example.com/api/live?limit=5',initiatorType:'fetch',duration:12.4}]}};
 const oldDoc=globalThis.document,oldWin=globalThis.window;try{globalThis.document=doc;globalThis.window=win;const report=collectRenderedReferences();assert.equal(report.coverage.shadows,1);assert.ok(report.candidates.some(x=>x.url.endsWith('/api/shadow')&&x.verification==='unverified'));assert.ok(report.candidates.some(x=>x.url.endsWith('/api/live')&&x.verification==='observed'));}finally{if(oldDoc===undefined)delete globalThis.document;else globalThis.document=oldDoc;if(oldWin===undefined)delete globalThis.window;else globalThis.window=oldWin;}
});

test('observer uses explicit window.location and visits same-origin frames only',()=>{
 const leaf=url=>({tagName:'DIV',getAttributeNames:()=>['data-endpoint'],getAttribute:()=>url,childNodes:[]});
 const perf={getEntriesByType:()=>[]};
 const frame=(origin,url)=>({tagName:'IFRAME',getAttributeNames:()=>[],childNodes:[],contentDocument:{location:{origin},baseURI:origin+'/',querySelectorAll:()=>[leaf(url)],defaultView:{performance:perf}}});
 const doc={baseURI:'https://example.com/',querySelectorAll:()=>[frame('https://example.com','/api/frame'),frame('https://other.example','/api/excluded')]};
 const win={location:{origin:'https://example.com'},performance:perf};
 const oldDoc=globalThis.document,oldWin=globalThis.window;try{globalThis.document=doc;globalThis.window=win;const report=collectRenderedReferences();assert.equal(report.coverage.frames,1);assert.ok(report.candidates.some(x=>x.url==='https://example.com/api/frame'));assert.ok(!report.candidates.some(x=>x.url.endsWith('/api/excluded')));}finally{if(oldDoc===undefined)delete globalThis.document;else globalThis.document=oldDoc;if(oldWin===undefined)delete globalThis.window;else globalThis.window=oldWin;}
 assert.match(observationScript(),/===window\.location\.origin/);
});
