import React, {useEffect, useRef, useState} from 'react';
import {Alert, Box, Button, Chip, Divider, FormControlLabel, Grid, MenuItem, Paper, Stack, Switch, TextField, Typography} from '@mui/material';
import {DataObjectRounded, PublicRounded, DownloadRounded, SearchRounded} from '@mui/icons-material';
import {GlassCard} from './components';
import {collectRenderedReferences} from '../utils/pageObservation.mjs';
import {normalizeCapture} from '../utils/captureImport.mjs';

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
  const [crawl,setCrawl]=useState(null);
  const [maxPages,setMaxPages]=useState(4);
  const [maxDepth,setMaxDepth]=useState(2);
  const [capture,setCapture]=useState(null);
  const [scriptLimit,setScriptLimit]=useState(18);
  const [inspectFrames,setInspectFrames]=useState(true);
  const [inspectData,setInspectData]=useState(true);
  const [params,setParams]=useState('{}');
  const [operation,setOperation]=useState('select');
  const [path,setPath]=useState('');
  const [inspection,setInspection]=useState(null);
  const [result,setResult]=useState(null);
  const [busy,setBusy]=useState('');
  const [error,setError]=useState('');
  const [tab,setTab]=useState('summary');
  const [filter,setFilter]=useState('');
  const [candidateView,setCandidateView]=useState('get');
  const [checked,setChecked]=useState({});
  const controller=useRef(null);
  useEffect(()=>()=>controller.current?.abort(),[]);
  async function run(type, override) {
    if(controller.current)return;
    setError('');
    const target=(override || (type==='api'?apiUrl:pageUrl)).trim();
    if(!target){setError('Enter a complete HTTP or HTTPS URL.');return;}
    let body={url:target};
    if(type==='crawl'){body={...body,maxPages,maxDepth,scriptLimit:Math.min(scriptLimit,5),scanScripts,inspectData};setCrawl(null);setInspection(null);setChecked({});}
    else if(type==='inspect'){body.scanScripts=scanScripts;body.deepScan=deepScan;body.scriptLimit=scriptLimit;body.inspectFrames=inspectFrames;body.inspectData=inspectData;setInspection(null);setCrawl(null);setChecked({});setTab('summary');}
    else {
      try {const parsed=type==='verify'?{}:JSON.parse(params);if(!parsed||typeof parsed!=='object'||Array.isArray(parsed))throw new Error('Expected an object.');body={...body,method:'GET',params:parsed,operation,path};} catch(e){setError(`Invalid query parameters: ${e.message}`);return;}
      setResult(null);
    }
    const current=new AbortController();controller.current=current;setBusy(type);
    try {
      const response=await fetch(type==='crawl'?'/api/site-crawl':type==='inspect'?'/api/web-proxy':'/api/public-api',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify(body),signal:current.signal});
      const data=await response.json().catch(()=>{throw new Error(`Unexpected server response (HTTP ${response.status}). Check that Pages Functions are deployed.`);});
      if(!response.ok||!data.ok)throw new Error(data.error||`HTTP ${response.status}`);
      if(type==='crawl')setCrawl(data);else if(type==='inspect')setInspection(data);else {setResult(data);if(type==='verify'){setChecked(previous=>({...previous,[target]:{classification:data.anonymousResponse,status:data.page?.status}}));setApiUrl(target);setParams('{}');}}
    } catch(e){setError(e.name==='AbortError'?'Request cancelled.':e.message);} finally {if(controller.current===current){controller.current=null;setBusy('');}}
  }
  async function importCapture(file){if(!file)return;try{if(file.size>10_000_000)throw new Error('Capture exceeds 10 MB.');setCapture(normalizeCapture(JSON.parse(await file.text())));setError('');}catch(e){setError(e.message);}}
  function observeCurrentTab(){try{setCapture(normalizeCapture(collectRenderedReferences()));setError('');}catch(e){setError(e.message);}}
  function loadCandidate(url){setApiUrl(url);setParams('{}');setResult(null);}
  const allCandidates=Array.from(new Map([...(capture?.candidates||[]),...(inspection?.candidates||[]),...(crawl?.candidates||[])].map(c=>[`${c.method} ${c.url}`,c])).values());
  const category=c=>c.category|| (c.method==='GET'?'get-reference':c.method==='unknown'?'unknown':'non-get');
  const getCandidate=c=>['documented-get','get-reference'].includes(category(c));
  const candidates=allCandidates.filter(c=>(candidateView==='all'||(candidateView==='get'&&getCandidate(c))||(candidateView==='verified'&&(checked[c.url]?.classification==='anonymous-json'||c.anonymousResponse==='anonymous-json')&&getCandidate(c)))&&`${c.url} ${c.evidence} ${c.confidence} ${c.method} ${c.verification}`.toLowerCase().includes(filter.toLowerCase()));
  const page=inspection?.page;
  const output=result?.page;
  const status=(p)=>p&&<Stack direction="row" flexWrap="wrap" gap={0.75} alignItems="center"><Chip size="small" label={`HTTP ${p.status}`} color={p.upstreamOk?'success':'warning'}/><Chip size="small" label={p.kind}/><Chip size="small" label={`${p.bytes.toLocaleString()} bytes`}/><Chip size="small" label={`${p.elapsedMs} ms`}/>{p.truncated&&<Chip size="small" color="warning" label="Truncated"/>}{p.reason&&<Chip size="small" color="warning" label={p.reason.replaceAll('_',' ')}/>}</Stack>;
  return <GlassCard><Stack spacing={2.2}>
    <Stack direction="row" justifyContent="space-between" alignItems="center" flexWrap="wrap" gap={1}>
      <Box><Typography variant="overline" color="primary">Advanced scrape tools · V7</Typography><Typography variant="h5" fontWeight={900}>Public web proxy & API workbench</Typography><Typography color="text.secondary">Fetch source HTML from the server, discover public endpoint references in scripts, embedded data and browser-local observations, and inspect anonymous GET responses without browser CORS restrictions.</Typography></Box>
      {busy&&<Button color="warning" variant="outlined" onClick={()=>controller.current?.abort()}>Cancel</Button>}
    </Stack>
    {error&&<Alert severity="error">{error}</Alert>}
    <Grid container spacing={2}>
      <Grid item xs={12} md={6}><Paper variant="outlined" sx={{p:2,height:'100%'}}><Stack spacing={1.5}>
        <Typography variant="h6" fontWeight={800}><PublicRounded sx={{verticalAlign:'middle',mr:1}}/>Proxy page inspector</Typography>
        <TextField size="small" fullWidth label="Website URL" placeholder="https://example.com" value={pageUrl} onChange={e=>setPageUrl(e.target.value)}/>
        {seedUrl&&<Button size="small" onClick={()=>setPageUrl(seedUrl)} disabled={!!busy}>Use current crawl URL</Button>}
        <FormControlLabel control={<Switch checked={scanScripts} onChange={e=>setScanScripts(e.target.checked)}/>} label="Inspect same-origin JavaScript files"/>
        <FormControlLabel control={<Switch checked={deepScan} onChange={e=>setDeepScan(e.target.checked)}/>} label="Deep static discovery"/>
        {deepScan&&<><TextField size="small" select label="Same-origin script budget" value={scriptLimit} onChange={e=>setScriptLimit(Number(e.target.value))}>{[3,7,12,18].map(n=><MenuItem key={n} value={n}>{n} scripts</MenuItem>)}</TextField><FormControlLabel control={<Switch checked={inspectFrames} onChange={e=>setInspectFrames(e.target.checked)}/>} label="Inspect up to 3 explicitly embedded same-origin frames"/><FormControlLabel control={<Switch checked={inspectData} onChange={e=>setInspectData(e.target.checked)}/>} label="Inspect up to 4 explicitly linked JSON assets"/><Typography variant="caption" color="text.secondary">Follows module preloads, linked scripts, imports and up to 3 linked source maps. No Browser Run or operator host setting needed.</Typography></>}
        <Button variant="contained" startIcon={<SearchRounded/>} disabled={!!busy} onClick={()=>run('inspect')}>{busy==='inspect'?'Fetching…':'Find public API references'}</Button>
        {page&&<><Divider/>{status(page)}<Typography variant="caption" sx={{overflowWrap:'anywhere'}}>Final URL: {page.finalUrl}</Typography>
          <Typography variant="caption">Scripts {inspection.coverage?.scriptsScanned||0} · maps {inspection.coverage?.mapsScanned||0} · data assets {inspection.coverage?.dataScanned||0} · frames {inspection.coverage?.framesScanned||0} · declarative shadow templates {inspection.coverage?.declarativeOpenShadowTemplates||0}</Typography>
          {inspection.warnings?.map((w,i)=><Alert key={i} severity="warning">{w}</Alert>)}
          {page.kind==='html'&&<><Typography fontWeight={700}>{inspection.document?.title||'Untitled page'}</Typography><Typography variant="body2">{inspection.document?.description}</Typography><Stack direction="row" gap={1} flexWrap="wrap"><Chip size="small" label={`${inspection.document?.links?.length||0} links`}/><Chip size="small" label={`${inspection.document?.scripts?.length||0} scripts`}/><Chip size="small" label={`${inspection.candidates?.length||0} API hints`}/></Stack></>}
          {page.kind==='error'&&<Alert severity="warning">The upstream server did not allow or complete this request. No access controls are bypassed.</Alert>}
          <TextField size="small" select label="Inspect response" value={tab} onChange={e=>setTab(e.target.value)}>{['summary','readable text','source','structured data','links','images','scripts','linked assets','coverage','headers'].map(x=><MenuItem key={x} value={x}>{x}</MenuItem>)}</TextField>
          <CodePreview value={tab==='source'?page.text:tab==='readable text'?inspection.document?.textPreview||page.text:tab==='images'?inspection.document?.images||[]:tab==='structured data'?inspection.document?.structured||page.jsonData:tab==='links'?inspection.document?.links||[]:tab==='scripts'?inspection.scannedScripts:tab==='linked assets'?{data:inspection.scannedData,frames:inspection.scannedFrames}:tab==='coverage'?inspection.coverage:tab==='headers'?{headers:page.headers,redirects:page.redirects}:{headings:inspection.document?.headings||[],contentType:page.contentType,redirects:page.redirects,jsonValid:page.jsonValid}}/>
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
        {output&&<><Divider/>{status(output)}{result.anonymousResponse&&<Alert severity={result.anonymousResponse==='anonymous-json'?'success':'info'}>{result.anonymousResponse==='anonymous-json'?'Valid JSON returned without credentials. Check the provider’s permitted usage.':`Response classification: ${result.anonymousResponse}`}</Alert>}<Typography variant="caption" sx={{overflowWrap:'anywhere'}}>{output.finalUrl}</Typography>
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
    <Paper variant="outlined" sx={{p:2}}><Stack spacing={1.3}><Typography variant="h6" fontWeight={800}>Browser-local network & DOM evidence</Typography><Typography variant="body2" color="text.secondary">Inspect this tab's open shadow roots, accessible same-origin frames and Resource Timing, or import an anonymous target tab's DevTools HAR. Cross-origin target documents cannot be inspected directly from ScrapeWebsite; no remote browser service is used.</Typography><Stack direction={{xs:'column',sm:'row'}} gap={1}><Button variant="outlined" disabled={!!busy} onClick={observeCurrentTab}>Inspect current tab</Button><Button variant="outlined" component="label" disabled={!!busy}>Import HAR / observation JSON<input hidden type="file" accept=".har,.json,application/json" onChange={e=>{importCapture(e.target.files?.[0]);e.target.value='';}}/></Button><Button size="small" component="a" href="/scrapewebsite-local-observer.js" download>Download local DOM observer</Button></Stack><Typography variant="caption" color="text.secondary">Use an anonymous tab on a permitted site. The optional readable observer runs there only when you execute it, downloads metadata locally, and does not upload it. Import that JSON here. HAR import reads request metadata only; never uploads the file.</Typography>{capture&&<><Alert severity="info">{capture.candidates.length} references · {capture.coverage.source} · {capture.coverage.shadows} open shadow roots · {capture.coverage.frames} accessible frames</Alert><Stack direction="row" gap={1}><Button size="small" onClick={()=>saveJson(capture,'browser-evidence.json')}>Export sanitized evidence</Button><Button size="small" onClick={()=>setCapture(null)}>Clear evidence</Button></Stack></>}</Stack></Paper>
    <Paper variant="outlined" sx={{p:2}}><Stack spacing={1.5}>
      <Typography variant="h6" fontWeight={800}>Multi-page site discovery</Typography>
      <Typography variant="body2" color="text.secondary">Uses the website URL above, follows same-origin navigation links and published pagination, reuses fetched assets, and respects robots.txt. Linked scripts are limited to five per page and all requests share a bounded budget. Use the final canonical website URL.</Typography>
      <Stack direction={{xs:'column',sm:'row'}} gap={1}>
        <TextField size="small" select label="Maximum pages" value={maxPages} onChange={e=>setMaxPages(Number(e.target.value))}>{[1,2,3,4,5,6].map(n=><MenuItem key={n} value={n}>{n}</MenuItem>)}</TextField>
        <TextField size="small" select label="Traversal depth" value={maxDepth} onChange={e=>setMaxDepth(Number(e.target.value))}>{[0,1,2,3].map(n=><MenuItem key={n} value={n}>{n}</MenuItem>)}</TextField>
        <Button variant="contained" disabled={!!busy} onClick={()=>run('crawl')}>{busy==='crawl'?'Crawling…':'Crawl & discover'}</Button>
      </Stack>
      {crawl&&<><Alert severity="info">{crawl.coverage.pagesScanned} pages · {crawl.coverage.requestsMade} response records · {crawl.coverage.cacheHits} asset cache hits · {crawl.coverage.stopped}</Alert>
        {crawl.warnings?.map((w,i)=><Alert key={i} severity="warning">{w}</Alert>)}
        <Typography variant="subtitle2">Visited pages and discovery coverage</Typography><CodePreview value={crawl.pages}/>
        <Typography variant="subtitle2">Proxy request trace</Typography><CodePreview value={crawl.requests}/>
        <Typography variant="subtitle2">Navigation graph</Typography><CodePreview value={crawl.edges}/>
        <Button startIcon={<DownloadRounded/>} onClick={()=>saveJson(crawl,'site-crawl.json')}>Export crawl report</Button>
      </>}
    </Stack></Paper>
    {(inspection||capture||crawl)&&<Stack spacing={1}><Divider/><Typography variant="h6" fontWeight={800}>Discovered endpoint references ({allCandidates.length})</Typography>
      <Typography variant="body2" color="text.secondary">Only documented or explicit GET references are shown by default. References are not verified APIs. Test only endpoints intended for public read-only access. A successful JSON response does not grant permission for unrestricted use. Explicitly published JSON assets may be fetched during discovery; undocumented endpoint candidates are not automatically probed.</Typography>
      <Stack direction={{xs:'column',sm:'row'}} gap={1}><Chip label={`${allCandidates.filter(getCandidate).length} GET references`}/><Chip color="success" label={`${new Set([...Object.keys(checked).filter(k=>checked[k].classification==='anonymous-json'),...allCandidates.filter(c=>c.anonymousResponse==='anonymous-json').map(c=>c.url)]).size} anonymous JSON responses`}/></Stack>
      <TextField size="small" select label="Show endpoints" value={candidateView} onChange={e=>setCandidateView(e.target.value)}><MenuItem value="get">GET references (exclude metadata)</MenuItem><MenuItem value="verified">Verified anonymous JSON responses</MenuItem><MenuItem value="all">All references and metadata</MenuItem></TextField>
      <TextField size="small" label="Filter candidates" value={filter} onChange={e=>setFilter(e.target.value)}/>
      {candidates.length===0&&<Typography color="text.secondary">No matching endpoints. A page may not publish any anonymous data API. Inspect coverage or provide the URL of a published OpenAPI JSON document.</Typography>}
      <Box sx={{maxHeight:420,overflow:'auto'}}><Stack spacing={1}>{candidates.map(c=><Paper key={`${c.method} ${c.url}`} variant="outlined" sx={{p:1.2}}><Stack direction={{xs:'column',sm:'row'}} alignItems={{sm:'center'}} gap={1} justifyContent="space-between"><Box sx={{minWidth:0}}><Typography variant="body2" fontWeight={700} sx={{overflowWrap:'anywhere'}}>{c.url}</Typography><Typography variant="caption" color="text.secondary" sx={{overflowWrap:'anywhere',display:'block'}}>{c.evidence} · {c.method} · {c.confidence} confidence · {c.verification} · {c.sourceUrl}</Typography><Chip size="small" label={category(c)}/>{checked[c.url]&&getCandidate(c)&&<Chip size="small" color={checked[c.url].classification==='anonymous-json'?'success':'default'} label={`${checked[c.url].classification} · HTTP ${checked[c.url].status}`}/>}{c.anonymousResponse==='anonymous-json'&&<Chip size="small" color="success" label="Anonymous JSON · published asset"/>}{c.status!=null&&<Chip size="small" label={`HTTP ${c.status}`}/>}{c.evidenceSources?.length>1&&<Typography variant="caption" display="block">{c.evidenceSources.length} evidence sources</Typography>}</Box><Stack direction="row" gap={1}><Button size="small" variant="outlined" disabled={!!busy||!/^https?:/.test(c.url)||!getCandidate(c)} onClick={()=>loadCandidate(c.url)}>Load GET</Button><Button size="small" disabled={!!busy||!/^https?:/.test(c.url)||!getCandidate(c)} onClick={()=>{if(window.confirm("Confirm this endpoint is intended for anonymous public read-only access. Send one GET request without credentials?"))run('verify',c.url);}}>Test public GET</Button></Stack></Stack></Paper>)}</Stack></Box>
    </Stack>}
  </Stack></GlassCard>;
}
