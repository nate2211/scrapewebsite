import React, {useEffect, useRef, useState} from 'react';
import {Alert, Box, Button, Chip, Divider, FormControlLabel, Grid, MenuItem, Paper, Stack, Switch, TextField, Typography} from '@mui/material';
import {DataObjectRounded, PublicRounded, DownloadRounded, SearchRounded} from '@mui/icons-material';
import {GlassCard} from './components';

const operations = ['select','count','sum','average','min','max'];
const preview = (value) => typeof value === 'string' ? value : JSON.stringify(value,null,2) ?? '';
function CodePreview({value}) {
  return <Box component="pre" sx={{m:0,p:1.5,bgcolor:'action.hover',borderRadius:1,maxHeight:380,overflow:'auto',whiteSpace:'pre-wrap',overflowWrap:'anywhere',fontSize:12,fontFamily:'monospace'}}>{preview(value).slice(0,150000)}</Box>;
}
function saveJson(value, filename) {
  const url = URL.createObjectURL(new Blob([JSON.stringify(value,null,2)],{type:'application/json'}));
  const a = document.createElement('a'); a.href=url; a.download=filename; a.click(); setTimeout(()=>URL.revokeObjectURL(url),1000);
}
export default function PublicWebWorkbench({seedUrl=''}) {
  const [pageUrl,setPageUrl]=useState(seedUrl);
  const [apiUrl,setApiUrl]=useState('');
  const [scanScripts,setScanScripts]=useState(true);
  const [deepScan,setDeepScan]=useState(true);
  const [rendered,setRendered]=useState(null);
  const [params,setParams]=useState('{}');
  const [operation,setOperation]=useState('select');
  const [path,setPath]=useState('');
  const [inspection,setInspection]=useState(null);
  const [result,setResult]=useState(null);
  const [busy,setBusy]=useState('');
  const [error,setError]=useState('');
  const [tab,setTab]=useState('summary');
  const [filter,setFilter]=useState('');
  const controller=useRef(null);
  useEffect(()=>()=>controller.current?.abort(),[]);
  async function run(type, override) {
    if(controller.current)return;
    setError('');
    const target=(override || (type==='api'?apiUrl:pageUrl)).trim();
    if(!target){setError('Enter a complete HTTP or HTTPS URL.');return;}
    let body={url:target};
    if(type==='inspect'){body.scanScripts=scanScripts;body.deepScan=deepScan;setInspection(null);setRendered(null);setTab('summary');}
    else if(type==='render'){setRendered(null);}
    else {
      try {const parsed=JSON.parse(params);if(!parsed||typeof parsed!=='object'||Array.isArray(parsed))throw new Error('Expected an object.');body={...body,method:'GET',params:parsed,operation,path};} catch(e){setError(`Invalid query parameters: ${e.message}`);return;}
      setResult(null);
    }
    const current=new AbortController();controller.current=current;setBusy(type);
    try {
      const response=await fetch(type==='inspect'?'/api/web-proxy':type==='render'?'/api/api-sniffer':'/api/public-api',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify(body),signal:current.signal});
      const data=await response.json().catch(()=>{throw new Error(`Unexpected server response (HTTP ${response.status}). Check that Pages Functions are deployed.`);});
      if(!response.ok||!data.ok)throw new Error(data.error||`HTTP ${response.status}`);
      if(type==='inspect')setInspection(data);else if(type==='render')setRendered(data);else setResult(data);
    } catch(e){setError(e.name==='AbortError'?'Request cancelled.':e.message);} finally {if(controller.current===current){controller.current=null;setBusy('');}}
  }
  async function importCapture(file){if(!file)return;try{if(file.size>2_000_000)throw new Error('Capture exceeds 2 MB.');const report=JSON.parse(await file.text());if(!Array.isArray(report.candidates)||report.candidates.length>500)throw new Error('Invalid capture report.');const rows=report.candidates.filter(c=>c&&typeof c.url==='string'&&c.url.length<=2048&&typeof c.method==='string'&&typeof c.evidence==='string'&&/^https?:|^wss?:/.test(c.url));setRendered({...report,candidates:rows,warnings:Array.isArray(report.warnings)?report.warnings.filter(w=>typeof w==='string').slice(0,10):[]});setError('');}catch(e){setError(e.message);}}
  function loadCandidate(url){setApiUrl(url);setParams('{}');setResult(null);}
  const allCandidates=Array.from(new Map([...(inspection?.candidates||[]),...(rendered?.candidates||[])].map(c=>[`${c.method} ${c.url}`,c])).values());
  const candidates=allCandidates.filter(c=>`${c.url} ${c.evidence} ${c.confidence} ${c.method} ${c.verification}`.toLowerCase().includes(filter.toLowerCase()));
  const page=inspection?.page;
  const output=result?.page;
  const status=(p)=>p&&<Stack direction="row" flexWrap="wrap" gap={0.75} alignItems="center"><Chip size="small" label={`HTTP ${p.status}`} color={p.upstreamOk?'success':'warning'}/><Chip size="small" label={p.kind}/><Chip size="small" label={`${p.bytes.toLocaleString()} bytes`}/><Chip size="small" label={`${p.elapsedMs} ms`}/>{p.truncated&&<Chip size="small" color="warning" label="Truncated"/>}{p.reason&&<Chip size="small" color="warning" label={p.reason.replaceAll('_',' ')}/>}</Stack>;
  return <GlassCard><Stack spacing={2.2}>
    <Stack direction="row" justifyContent="space-between" alignItems="center" flexWrap="wrap" gap={1}>
      <Box><Typography variant="overline" color="primary">Advanced scrape tools · V4</Typography><Typography variant="h5" fontWeight={900}>Public web proxy & API workbench</Typography><Typography color="text.secondary">Fetch source HTML from the server, discover public endpoint references in scripts, rendered DOM and resource timing, and inspect anonymous GET responses without browser CORS restrictions.</Typography></Box>
      {busy&&<Button color="warning" variant="outlined" onClick={()=>controller.current?.abort()}>Cancel</Button>}
    </Stack>
    {error&&<Alert severity="error">{error}</Alert>}
    <Grid container spacing={2}>
      <Grid item xs={12} md={6}><Paper variant="outlined" sx={{p:2,height:'100%'}}><Stack spacing={1.5}>
        <Typography variant="h6" fontWeight={800}><PublicRounded sx={{verticalAlign:'middle',mr:1}}/>Proxy page inspector</Typography>
        <TextField size="small" fullWidth label="Website URL" placeholder="https://example.com" value={pageUrl} onChange={e=>setPageUrl(e.target.value)}/>
        {seedUrl&&<Button size="small" onClick={()=>setPageUrl(seedUrl)} disabled={!!busy}>Use current crawl URL</Button>}
        <FormControlLabel control={<Switch checked={scanScripts} onChange={e=>setScanScripts(e.target.checked)}/>} label="Inspect same-origin JavaScript files"/>
        <FormControlLabel control={<Switch checked={deepScan} onChange={e=>setDeepScan(e.target.checked)}/>} label="Deep static discovery (7 scripts, 2 linked source maps)"/>
        <Button variant="outlined" disabled={!!busy} onClick={()=>run('render')}>{busy==='render'?'Rendering…':'Rendered API sniffer'}</Button>
        <Typography variant="caption" color="text.secondary">Rendered discovery requires an operator-approved host and Cloudflare Browser Run. Resource Timing is not full request interception.</Typography>
        <Button component="label" size="small" disabled={!!busy}>Import local Playwright capture<input hidden type="file" accept="application/json,.json" onChange={e=>{importCapture(e.target.files?.[0]);e.target.value='';}}/></Button>
        {rendered&&<><Alert severity="info">{rendered.candidates.length} rendered references · {rendered.coverage?.shadows||0} open shadow roots · {rendered.coverage?.frames||0} same-origin frames</Alert>{rendered.warnings?.map((w,i)=><Alert key={i} severity="warning">{w}</Alert>)}<Button size="small" onClick={()=>saveJson(rendered,'rendered-api-discovery.json')}>Export rendered discovery</Button></>}
        <Button variant="contained" startIcon={<SearchRounded/>} disabled={!!busy} onClick={()=>run('inspect')}>{busy==='inspect'?'Fetching…':'Fetch & discover'}</Button>
        {page&&<><Divider/>{status(page)}<Typography variant="caption" sx={{overflowWrap:'anywhere'}}>Final URL: {page.finalUrl}</Typography>
          {inspection.warnings?.map((w,i)=><Alert key={i} severity="warning">{w}</Alert>)}
          {page.kind==='html'&&<><Typography fontWeight={700}>{inspection.document?.title||'Untitled page'}</Typography><Typography variant="body2">{inspection.document?.description}</Typography><Stack direction="row" gap={1} flexWrap="wrap"><Chip size="small" label={`${inspection.document?.links?.length||0} links`}/><Chip size="small" label={`${inspection.document?.scripts?.length||0} scripts`}/><Chip size="small" label={`${inspection.candidates?.length||0} API hints`}/></Stack></>}
          {page.kind==='error'&&<Alert severity="warning">The upstream server did not allow or complete this request. No access controls are bypassed.</Alert>}
          <TextField size="small" select label="Inspect response" value={tab} onChange={e=>setTab(e.target.value)}>{['summary','readable text','source','structured data','links','images','scripts','headers'].map(x=><MenuItem key={x} value={x}>{x}</MenuItem>)}</TextField>
          <CodePreview value={tab==='source'?page.text:tab==='readable text'?inspection.document?.textPreview||page.text:tab==='images'?inspection.document?.images||[]:tab==='structured data'?inspection.document?.structured||page.jsonData:tab==='links'?inspection.document?.links||[]:tab==='scripts'?inspection.scannedScripts:tab==='headers'?{headers:page.headers,redirects:page.redirects}:{headings:inspection.document?.headings||[],contentType:page.contentType,redirects:page.redirects,jsonValid:page.jsonValid}}/>
          <Button size="small" startIcon={<DownloadRounded/>} onClick={()=>saveJson(inspection,'proxy-inspection.json')}>Export inspection</Button>
        </>}
      </Stack></Paper></Grid>
      <Grid item xs={12} md={6}><Paper variant="outlined" sx={{p:2,height:'100%'}}><Stack spacing={1.5}>
        <Typography variant="h6" fontWeight={800}><DataObjectRounded sx={{verticalAlign:'middle',mr:1}}/>Public API request builder</Typography>
        <TextField size="small" fullWidth label="GET endpoint URL" placeholder="https://api.example.com/v1/items" value={apiUrl} onChange={e=>setApiUrl(e.target.value)}/>
        <TextField size="small" label="Query parameters (JSON object)" multiline minRows={2} value={params} onChange={e=>setParams(e.target.value)} helperText={'Example: {"limit": 10}. No keys, tokens, cookies or credentials.'}/>
        <Stack direction={{xs:'column',sm:'row'}} gap={1}>
          <TextField size="small" select label="JSON operation" value={operation} onChange={e=>setOperation(e.target.value)} sx={{minWidth:130}}>{operations.map(op=><MenuItem value={op} key={op}>{op}</MenuItem>)}</TextField>
          <TextField size="small" fullWidth label="JSON path (optional)" placeholder="items.*.price" value={path} onChange={e=>setPath(e.target.value)}/>
        </Stack>
        <Typography variant="caption" color="text.secondary">GET-only. Select fields, count records, sum, average, min or max numeric values. No downloaded code is executed.</Typography>
        <Button variant="contained" startIcon={<DataObjectRounded/>} disabled={!!busy} onClick={()=>run('api')}>{busy==='api'?'Requesting…':'Send public GET request'}</Button>
        {output&&<><Divider/>{status(output)}<Typography variant="caption" sx={{overflowWrap:'anywhere'}}>{output.finalUrl}</Typography>
          {output.kind==='html'&&<Alert severity="warning">HTML returned instead of JSON. It may be a normal web page or access challenge.</Alert>}
          {output.kind==='json'&&!output.jsonValid&&<Alert severity="warning">Response JSON is incomplete or invalid.</Alert>}
          {result.computationError&&<Alert severity="warning">{result.computationError}</Alert>}
          {result.computation&&<><Typography variant="subtitle2">Computed result</Typography><CodePreview value={result.computation}/></>}
          <Typography variant="subtitle2">Response body</Typography><CodePreview value={output.jsonValid?output.jsonData:output.text}/>
          <Typography variant="subtitle2">Response headers</Typography><CodePreview value={{headers:output.headers,redirects:output.redirects}}/>
          <Button size="small" startIcon={<DownloadRounded/>} onClick={()=>saveJson(result,'public-api-response.json')}>Export response</Button>
        </>}
      </Stack></Paper></Grid>
    </Grid>
    {(inspection||rendered)&&<Stack spacing={1}><Divider/><Typography variant="h6" fontWeight={800}>Discovered endpoint references ({allCandidates.length})</Typography>
      <Typography variant="body2" color="text.secondary">Static candidates are unverified. Observed means the browser reported a resource, not that anonymous replay is permitted. Load one into the request builder and confirm it is intended for anonymous read-only access before sending a request.</Typography>
      <TextField size="small" label="Filter candidates" value={filter} onChange={e=>setFilter(e.target.value)}/>
      {candidates.length===0&&<Typography color="text.secondary">No matching API references. Try deep static discovery or a rendered capture on an approved website.</Typography>}
      <Box sx={{maxHeight:420,overflow:'auto'}}><Stack spacing={1}>{candidates.map(c=><Paper key={`${c.method} ${c.url}`} variant="outlined" sx={{p:1.2}}><Stack direction={{xs:'column',sm:'row'}} alignItems={{sm:'center'}} gap={1} justifyContent="space-between"><Box sx={{minWidth:0}}><Typography variant="body2" fontWeight={700} sx={{overflowWrap:'anywhere'}}>{c.url}</Typography><Typography variant="caption" color="text.secondary" sx={{overflowWrap:'anywhere',display:'block'}}>{c.evidence} · {c.method} · {c.confidence} confidence · {c.verification} · {c.sourceUrl}</Typography>{c.status!=null&&<Chip size="small" label={`HTTP ${c.status}`}/>}{c.evidenceSources?.length>1&&<Typography variant="caption" display="block">{c.evidenceSources.length} evidence sources</Typography>}</Box><Button size="small" variant="outlined" disabled={!!busy||!/^https?:/.test(c.url)||!(['GET','unknown'].includes(c.method))} onClick={()=>loadCandidate(c.url)}>Load GET</Button></Stack></Paper>)}</Stack></Box>
    </Stack>}
  </Stack></GlassCard>;
}
