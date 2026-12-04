// Generate SQL locally from an authorized JSON catalog; inspect before importing.
import {readFileSync} from 'node:fs';
const rows=JSON.parse(readFileSync(process.argv[2],'utf8'));
if(!Array.isArray(rows)) throw new Error('Expected an array of {url,title,description,publishedAt}');
const sql=v=>"'"+String(v??'').replaceAll("'","''")+"'";
const seen=new Set();
for(const r of rows){let u;try{u=new URL(r.url);}catch{continue;}if(!['https:','http:'].includes(u.protocol)||u.username||u.password||!r.title)continue;u.hash='';if(seen.has(u.href))continue;seen.add(u.href);console.log(`DELETE FROM search_documents WHERE url=${sql(u.href)};\nINSERT INTO search_documents(url,title,description,published_at) VALUES(${sql(u.href)},${sql(String(r.title).slice(0,240))},${sql(String(r.description??'').slice(0,12000))},${sql(r.publishedAt)});`);}
