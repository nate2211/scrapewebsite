import React, {useEffect, useRef, useState} from 'react';
import {Alert, Box, Button, Chip, Divider, FormControlLabel, Grid, MenuItem, Paper, Stack, Switch, TextField, Typography} from '@mui/material';
import {DataObjectRounded, PublicRounded, DownloadRounded, SearchRounded} from '@mui/icons-material';
import {GlassCard} from './components';
import {collectRenderedReferences,startNetworkObservation} from '../utils/pageObservation.mjs';
import {normalizeCapture} from '../utils/captureImport.mjs';
import {buildRequestTemplate} from '../utils/requestTemplate.mjs';

const candidateKey=c=>`${c.method} ${c.urlTemplate?'template '+c.urlTemplate+' '+JSON.stringify((c.parameters||[]).map(p=>[p.location,p.name])):c.url}`;
const operations = ['select','count','sum','average','min','max'];
const preview = (value) => typeof value === 'string' ? value : JSON.stringify(value,null,2) ?? '';
function CodePreview({value}) {
  return <Box component="pre" sx={{m:0,p:1.5,bgcolor:'action.hover',borderRadius:1,maxHeight:380,overflow:'auto',whiteSpace:'pre-wrap',overflowWrap:'anywhere',fontSize:12,fontFamily:'monospace'}}>{preview(value).slice(0,500000)}</Box>;
}
function saveJson(value, filename) {
  const url = URL.createObjectURL(new Blob([JSON.stringify(value,null,2)],{type:'application/json'}));
  const a = document.createElement('a'); a.href=url; a.download=filename; a.click(); setTimeout(()=>URL.revokeObjectURL(url),1000);
}
export default function PublicWebWorkbench({seedUrl=''}) {
  const [pageUrl,setPageUrl]=useState(seedUrl);
  const [apiUrl,setApiUrl]=useState('');
  const [definition,setDefinition]=useState(null);
  const [parameterValues,setParameterValues]=useState({});
  const [scanScripts,setScanScripts]=useState(true);
  const [deepScan,setDeepScan]=useState(true);
  const [crawl,setCrawl]=useState(null);
  const [maxPages,setMaxPages]=useState(20);
  const [maxDepth,setMaxDepth]=useState(6);
  const [crawlEnabled,setCrawlEnabled]=useState(true);
  const [requestLimit,setRequestLimit]=useState(40);
  const [responseBytes,setResponseBytes]=useState(1000000);
  const [totalBytes,setTotalBytes]=useState(8000000);
  const [mapLimit,setMapLimit]=useState(3);
  const [dataLimit,setDataLimit]=useState(4);
  const [frameLimit,setFrameLimit]=useState(3);
  const [contentChars,setContentChars]=useState(100000);
  const [selectedPage,setSelectedPage]=useState(0);
  const [crawlTab,setCrawlTab]=useState('readableText');
  const [capture,setCapture]=useState(null);
  const [inspectSitemaps,setInspectSitemaps]=useState(true);
  const [additionalPages,setAdditionalPages]=useState('');
  const [inspectStyles,setInspectStyles]=useState(true);
  const [styleLimit,setStyleLimit]=useState(4);
  const [observerRows,setObserverRows]=useState(2000);
  const [observerNodes,setObserverNodes]=useState(30000);
  const [observerDepth,setObserverDepth]=useState(12);
  const [observerResources,setObserverResources]=useState(5000);
  const [observerJson,setObserverJson]=useState(15000);
  const [observerString,setObserverString]=useState(500000);
  const [observerUrl,setObserverUrl]=useState(4096);
  const [visibleCandidates,setVisibleCandidates]=useState(200);
  const [observeSeconds,setObserveSeconds]=useState(20);
  const [cacheInventory,setCacheInventory]=useState(false);
  const [observing,setObserving]=useState(false);
  const sessionRef=useRef(null);
  const observerTimer=useRef(null);
  const [scriptLimit,setScriptLimit]=useState(8);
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
  const apiBuilder=useRef(null);
  useEffect(()=>()=>{controller.current?.abort();sessionRef.current?.cancel();window.clearTimeout(observerTimer.current);},[]);
  const observerConfig={MAX_ROWS:observerRows,MAX_NODES:observerNodes,MAX_DEPTH:observerDepth,MAX_RESOURCES:observerResources,MAX_JSON_ITEMS:observerJson,MAX_STRING_LEN:observerString,MAX_URL_LEN:observerUrl,OBSERVE_SECONDS:observeSeconds,ENABLE_CACHE_API:cacheInventory};
  async function run(type, override) {
    if(controller.current)return;
    setError('');
    const target=(override || (type==='api'?apiUrl:pageUrl)).trim();
    if(!target){setError('Enter a complete HTTP or HTTPS URL.');return;}
    let body={url:target};
    if(type==='crawl'||type==='inspect'){
      body={...body,action:type==='crawl'?'crawl':'discover',maxPages,maxDepth,scriptLimit,scanScripts,deepScan,inspectData,inspectFrames,requestLimit,responseBytes,totalBytes,mapLimit,dataLimit,frameLimit,contentChars,inspectSitemaps,additionalPages:additionalPages.split(/\r?\n/).map(s=>s.trim()).filter(Boolean).slice(0,20),inspectStyles,styleLimit};
      setCrawl(null);setInspection(null);setChecked({});setDefinition(null);setTab('summary');setSelectedPage(0);setCrawlTab('readableText');
    }
    else {
      try {const parsed=type==='verify'?{}:JSON.parse(params);if(!parsed||typeof parsed!=='object'||Array.isArray(parsed))throw new Error('Expected an object.');body={...body,method:'GET',params:parsed,operation,path};} catch(e){setError(`Invalid query parameters: ${e.message}`);return;}
      setResult(null);
    }
    const current=new AbortController();controller.current=current;setBusy(type);
    try {
      const response=await fetch((type==='crawl'||type==='inspect')?'/api/web-proxy':'/api/public-api',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify(body),signal:current.signal});
      const data=await response.json().catch(()=>{throw new Error(`Unexpected server response (HTTP ${response.status}). Check that Pages Functions are deployed.`);});
      if(!response.ok||!data.ok)throw new Error(data.error||`HTTP ${response.status}`);
      if(type==='crawl')setCrawl(data);else if(type==='inspect')setInspection(data);else {setResult(data);const testedUrl=data.page?.finalUrl||target;setChecked(previous=>({...previous,[testedUrl]:{classification:data.anonymousResponse,status:data.page?.status}}));if(type==='verify'){setApiUrl(target);setParams('{}');}}
    } catch(e){setError(e.name==='AbortError'?'Request cancelled.':e.message);} finally {if(controller.current===current){controller.current=null;setBusy('');}}
  }
  async function importCapture(file){if(!file)return;try{if(file.size>10_000_000)throw new Error('Capture exceeds 10 MB.');setCapture(normalizeCapture(JSON.parse(await file.text())));setError('');}catch(e){setError(e.message);}}
  function observeCurrentTab(){try{setCapture(normalizeCapture(collectRenderedReferences(observerConfig)));setError('');}catch(e){setError(e.message);}}
  async function downloadObserver(){try{const response=await fetch('/scrapewebsite-local-observer.js');if(!response.ok)throw new Error('Local observer file unavailable.');const source=await response.text();const marker=/const cfg=\/\* OBSERVER_CONFIG \*\/[^\r\n]*;/;if(!marker.test(source))throw new Error('Local observer source is out of date.');const configured=source.replace(marker,()=>`const cfg=/* OBSERVER_CONFIG */${JSON.stringify(observerConfig)};`);const url=URL.createObjectURL(new Blob([configured],{type:'text/javascript'}));const a=document.createElement('a');a.href=url;a.download='scrapewebsite-local-observer.js';a.click();window.setTimeout(()=>URL.revokeObjectURL(url),1000);}catch(e){setError(e.message);}}
  async function stopObservation(){const session=sessionRef.current;if(!session)return;sessionRef.current=null;window.clearTimeout(observerTimer.current);try{const live=await session.stop();const snapshot=collectRenderedReferences(observerConfig);setCapture(normalizeCapture({candidates:[...live.candidates,...snapshot.candidates].slice(0,observerRows),coverage:{...snapshot.coverage,...live.coverage}}));}catch(e){setError(e.message);}finally{setObserving(false);}}
  function beginObservation(){if(sessionRef.current)return;try{sessionRef.current=startNetworkObservation(observerConfig);setObserving(true);observerTimer.current=window.setTimeout(stopObservation,observeSeconds*1000);}catch(e){setError(e.message);}}
  function loadCandidate(url){setApiUrl(url);setParams('{}');setResult(null);apiBuilder.current?.scrollIntoView({block:'start',behavior:'smooth'});}
  function selectDefinition(c){setDefinition(c);setParameterValues(Object.fromEntries((c.parameters||[]).map(p=>[p.name,p.default==null?'':String(p.default)])));setError('');apiBuilder.current?.scrollIntoView({block:'start',behavior:'smooth'});}
  let generated='',definitionError='';
  if(definition)try{generated=buildRequestTemplate(definition,parameterValues);}catch(e){definitionError=e.message;}
  const verifiedConcrete=Object.entries(checked).filter(([,v])=>v.classification==='anonymous-json').map(([url,v])=>({url,sourceUrl:url,method:'GET',evidence:'Successful anonymous request',confidence:'high',verification:'observed',anonymousResponse:'anonymous-json',status:v.status}));
  const allCandidates=Array.from(new Map([...verifiedConcrete,...(capture?.candidates||[]),...(inspection?.candidates||[]),...(crawl?.candidates||[])].map(c=>[candidateKey(c),c])).values());
  const category=c=>c.category|| (c.method==='GET'?'get-reference':c.method==='unknown'?'unknown':'non-get');
  const getCandidate=c=>['documented-get','get-reference'].includes(category(c));
  const candidates=allCandidates.filter(c=>(candidateView==='all'||(candidateView==='observed'&&['observed','attempted'].includes(c.verification))||(candidateView==='get'&&getCandidate(c))||(candidateView==='verified'&&(checked[c.url]?.classification==='anonymous-json'||c.anonymousResponse==='anonymous-json')&&getCandidate(c)))&&`${c.urlTemplate||c.url} ${(c.parameters||[]).map(p=>p.name).join(' ')} ${c.evidence} ${c.confidence} ${c.method} ${c.verification}`.toLowerCase().includes(filter.toLowerCase()));
  const page=inspection?.page;
  const output=result?.page;
  const status=(p)=>p&&<Stack direction="row" flexWrap="wrap" gap={0.75} alignItems="center"><Chip size="small" label={`HTTP ${p.status}`} color={p.upstreamOk?'success':'warning'}/><Chip size="small" label={p.kind}/><Chip size="small" label={`${p.bytes.toLocaleString()} bytes`}/><Chip size="small" label={`${p.elapsedMs} ms`}/>{p.truncated&&<Chip size="small" color="warning" label="Truncated"/>}{p.reason&&<Chip size="small" color="warning" label={p.reason.replaceAll('_',' ')}/>}</Stack>;
  return <GlassCard><Stack spacing={2.2}>
    <Stack direction="row" justifyContent="space-between" alignItems="center" flexWrap="wrap" gap={1}>
      <Box><Typography variant="overline" color="primary">Advanced scrape tools · V10</Typography><Typography variant="h5" fontWeight={900}>Proxy Inspector</Typography><Typography color="text.secondary">Fetch source HTML from the server, discover public endpoint references in scripts, embedded data and browser-local observations, and inspect anonymous GET responses without browser CORS restrictions.</Typography></Box>
      {busy&&<Button color="warning" variant="outlined" onClick={()=>controller.current?.abort()}>Cancel</Button>}
    </Stack>
    {error&&<Alert severity="error">{error}</Alert>}
    <Grid container spacing={2}>
      <Grid item xs={12}><Paper variant="outlined" sx={{p:2,height:'100%'}}><Stack spacing={1.5}>
        <Typography variant="h6" fontWeight={800}><PublicRounded sx={{verticalAlign:'middle',mr:1}}/>Website and crawl settings</Typography>
        <TextField size="small" fullWidth label="Website URL" placeholder="https://example.com" value={pageUrl} onChange={e=>setPageUrl(e.target.value)}/>
        {seedUrl&&<Button size="small" onClick={()=>setPageUrl(seedUrl)} disabled={!!busy}>Use current crawl URL</Button>}
        <FormControlLabel control={<Switch checked={scanScripts} onChange={e=>setScanScripts(e.target.checked)}/>} label="Inspect same-origin JavaScript files"/>
        <FormControlLabel control={<Switch checked={deepScan} onChange={e=>setDeepScan(e.target.checked)}/>} label="Deep static discovery"/>
        <FormControlLabel control={<Switch checked={crawlEnabled} onChange={e=>setCrawlEnabled(e.target.checked)}/>} label="Crawl linked pages as part of inspection"/>
        <Grid container spacing={1.5}>
          {[
            ...(crawlEnabled?[
              ['Maximum pages',maxPages,setMaxPages,[1,4,8,12,16,20]],
              ['Traversal depth',maxDepth,setMaxDepth,[0,1,2,3,4,5,6]],
              ['Retain source per page (characters)',contentChars,setContentChars,[20000,100000,250000,500000]]
            ]:[]),
            ['Total target requests',requestLimit,setRequestLimit,[12,24,32,36,40]],
            ['Maximum response (bytes)',responseBytes,setResponseBytes,[250000,500000,1000000,1500000,2000000]],
            ['Total response bytes',totalBytes,setTotalBytes,[1000000,4000000,8000000,12000000]],
            ...(deepScan&&scanScripts?[
              ['Scripts per page',scriptLimit,setScriptLimit,[3,5,8,12,18,24,30,36]],
              ['Source maps per page',mapLimit,setMapLimit,[0,1,3,6]]
            ]:[]),
            ...(deepScan&&inspectFrames? [['Frames per page',frameLimit,setFrameLimit,[0,1,3,6]]]:[]),
            ...(deepScan&&inspectData? [['JSON assets per page',dataLimit,setDataLimit,[0,2,4,6,10]]]:[])
          ].map(([label,value,setter,options])=><Grid item xs={12} sm={6} md={4} key={label}><TextField fullWidth size="small" select label={label} value={value} disabled={!!busy} onChange={e=>setter(Number(e.target.value))}>{options.map(n=><MenuItem key={n} value={n}>{n.toLocaleString()}</MenuItem>)}</TextField></Grid>)}
        </Grid>
        {crawlEnabled&&<><FormControlLabel control={<Switch checked={inspectSitemaps} onChange={e=>setInspectSitemaps(e.target.checked)}/>} label="Use published same-origin sitemaps when navigation links run out"/><TextField size="small" multiline minRows={2} label="Additional public page URLs (optional, one per line)" value={additionalPages} onChange={e=>setAdditionalPages(e.target.value)} helperText="Same-origin pages only; robots.txt still applies. Useful for SPAs with few initial links."/></>}
        {deepScan&&<><FormControlLabel control={<Switch checked={inspectStyles} onChange={e=>setInspectStyles(e.target.checked)}/>} label="Inspect linked same-origin CSS and responsive asset references"/>{inspectStyles&&<TextField size="small" select label="Stylesheets per page" value={styleLimit} onChange={e=>setStyleLimit(Number(e.target.value))}>{[0,2,4,8,12].map(n=><MenuItem key={n} value={n}>{n}</MenuItem>)}</TextField>}<FormControlLabel control={<Switch checked={inspectFrames} onChange={e=>setInspectFrames(e.target.checked)}/>} label="Inspect explicitly embedded same-origin frames"/><FormControlLabel control={<Switch checked={inspectData} onChange={e=>setInspectData(e.target.checked)}/>} label="Inspect explicitly linked JSON assets"/></>}
        <Typography variant="caption" color="text.secondary">Shared limits apply across pages, scripts, maps and assets; some request slots are reserved for page navigation. Large settings are ceilings, not guarantees. Crawling uses the canonical origin and respects robots.txt. No browser service or downloaded code execution.</Typography>
        <Button variant="contained" startIcon={<SearchRounded/>} disabled={!!busy} onClick={()=>run(crawlEnabled?'crawl':'inspect')}>{busy==='crawl'?'Crawling and inspecting…':busy==='inspect'?'Inspecting…':crawlEnabled?'Crawl & inspect website':'Inspect page'}</Button>
        {page&&<><Divider/>{status(page)}<Typography variant="caption" sx={{overflowWrap:'anywhere'}}>Final URL: {page.finalUrl}</Typography>
          <Typography variant="caption">Scripts {inspection.coverage?.scriptsScanned||0} · maps {inspection.coverage?.mapsScanned||0} · data assets {inspection.coverage?.dataScanned||0} · frames {inspection.coverage?.framesScanned||0} · styles {inspection.coverage?.stylesScanned||0} · resource references {inspection.coverage?.resourceReferences||0} · declarative shadow templates {inspection.coverage?.declarativeOpenShadowTemplates||0}</Typography>
          {inspection.warnings?.map((w,i)=><Alert key={i} severity="warning">{w}</Alert>)}
          {page.kind==='html'&&<><Typography fontWeight={700}>{inspection.document?.title||'Untitled page'}</Typography><Typography variant="body2">{inspection.document?.description}</Typography><Stack direction="row" gap={1} flexWrap="wrap"><Chip size="small" label={`${inspection.document?.links?.length||0} links`}/><Chip size="small" label={`${inspection.document?.scripts?.length||0} scripts`}/><Chip size="small" label={`${inspection.candidates?.length||0} API hints`}/></Stack></>}
          {page.kind==='error'&&<Alert severity="warning">The upstream server did not allow or complete this request. No access controls are bypassed.</Alert>}
          <TextField size="small" select label="Inspect response" value={tab} onChange={e=>setTab(e.target.value)}>{['summary','readable text','source','structured data','links','images','scripts','linked assets','coverage','headers'].map(x=><MenuItem key={x} value={x}>{x}</MenuItem>)}</TextField>
          <CodePreview value={tab==='source'?page.text:tab==='readable text'?inspection.document?.textPreview||page.text:tab==='images'?inspection.document?.images||[]:tab==='structured data'?inspection.document?.structured||page.jsonData:tab==='links'?inspection.document?.links||[]:tab==='scripts'?inspection.scannedScripts:tab==='linked assets'?{data:inspection.scannedData,frames:inspection.scannedFrames,styles:inspection.scannedStyles,resources:inspection.resources}:tab==='coverage'?inspection.coverage:tab==='headers'?{headers:page.headers,redirects:page.redirects}:{headings:inspection.document?.headings||[],contentType:page.contentType,redirects:page.redirects,jsonValid:page.jsonValid}}/>
          <Button size="small" startIcon={<DownloadRounded/>} onClick={()=>saveJson(inspection,'proxy-inspection.json')}>Export inspection</Button>
        </>}
        {crawl&&<><Divider/><Typography variant="h6">Crawl results</Typography>
          <Alert severity={crawl.coverage.robots?.error?"warning":"info"}>{crawl.coverage.pagesScanned} / {crawl.coverage.maxPages} pages · {crawl.coverage.targetAttempts??crawl.coverage.requestsMade} target attempts · {crawl.coverage.requestsMade} response records · {crawl.coverage.cacheHits} cache hits · {(crawl.coverage.receivedBytes||0).toLocaleString()} response bytes · {crawl.coverage.stopped}</Alert>
          {crawl.warnings?.map((w,i)=><Alert key={i} severity="warning">{w}</Alert>)}
          {crawl.pages.length>0&&<>
            <TextField size="small" select label="Crawled page" value={selectedPage} onChange={e=>setSelectedPage(Number(e.target.value))}>{crawl.pages.map((p,i)=><MenuItem key={i} value={i}>{i+1}. {p.title||p.finalUrl}</MenuItem>)}</TextField>
            <Typography variant="caption" sx={{overflowWrap:'anywhere'}}>{crawl.pages[selectedPage]?.finalUrl} · HTTP {crawl.pages[selectedPage]?.status} · depth {crawl.pages[selectedPage]?.depth}</Typography>
            {crawl.pages[selectedPage]?.content?.sourceTruncated&&<Alert severity="warning">Retained source is truncated. Discovery may have inspected more than the exported preview.</Alert>}
            <TextField size="small" select label="Inspect crawled content" value={crawlTab} onChange={e=>setCrawlTab(e.target.value)}>{['readableText','source','structuredData','links','images','headings','headers','redirects','scannedScripts','scannedData','scannedFrames','scannedStyles','resources','coverage','warnings'].map(n=><MenuItem key={n} value={n}>{n}</MenuItem>)}</TextField>
            <CodePreview value={crawl.pages[selectedPage]?.content?.[crawlTab]??crawl.pages[selectedPage]?.[crawlTab]??[]}/>
          </>}
          <Typography variant="subtitle2">Visited pages and discovery coverage</Typography><CodePreview value={crawl.pages.map(({content,...p})=>p)}/>
          {crawl.coverage.robots&&<><Typography variant="subtitle2">Robots.txt diagnostics</Typography><CodePreview value={crawl.coverage.robots}/>{crawl.coverage.robots.error&&<Typography variant="body2" color="text.secondary">Check the DNS or HTTP status above. For canonical redirects, try the final website URL. A crawl is not started if the site's policy cannot be established.</Typography>}</>}
          <Typography variant="subtitle2">Proxy request trace</Typography><CodePreview value={crawl.requests}/>
          <Typography variant="subtitle2">Traversal diagnostics</Typography><CodePreview value={crawl.coverage.navigation}/><Typography variant="subtitle2">Navigation graph</Typography><CodePreview value={crawl.edges}/>
          <Button startIcon={<DownloadRounded/>} onClick={()=>saveJson(crawl,'proxy-inspector-crawl.json')}>Export full crawl report</Button>
        </>}
      </Stack></Paper></Grid>
      <Grid item xs={12}><Paper ref={apiBuilder} variant="outlined" sx={{p:2,height:'100%'}}><Stack spacing={1.5}>
        <Typography variant="h6" fontWeight={800}><DataObjectRounded sx={{verticalAlign:'middle',mr:1}}/>Public API request builder</Typography>
        {definition&&<Paper variant="outlined" sx={{p:1.5}}><Stack spacing={1}><Typography fontWeight={700}>Request definition</Typography><Typography variant="body2" sx={{overflowWrap:'anywhere'}}>{definition.urlTemplate}</Typography><Alert severity="info">{definition.documentedPublic?'Published anonymous GET definition.':'Static inference only; authentication and public availability are unknown.'} Enter known public values; no identifiers are guessed.</Alert>{definition.parameters.map(p=><TextField key={`${p.location}:${p.name}`} size="small" label={`${p.name} (${p.location}${p.required?', required':''})`} value={parameterValues[p.name]??''} helperText={[p.type,p.description,p.example==null?'':`Documented example: ${p.example}`].filter(Boolean).join(' · ')} onChange={e=>setParameterValues(old=>({...old,[p.name]:e.target.value}))}/>)}<Typography variant="caption" sx={{overflowWrap:'anywhere'}}>{generated||definitionError}</Typography><Stack direction="row" gap={1}><Button disabled={!generated||!!busy} variant="outlined" onClick={()=>{if(definition.documentedPublic||window.confirm('Confirm this is intended for public read-only access before using the inferred request.')){loadCandidate(generated);setDefinition(null);}}}>Use generated URL</Button><Button onClick={()=>setDefinition(null)}>Close</Button></Stack></Stack></Paper>}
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
    <Paper variant="outlined" sx={{p:2}}><Stack spacing={1.3}>
      <Typography variant="h6" fontWeight={800}>Browser-local network & DOM evidence</Typography>
      <Typography variant="body2" color="text.secondary">Observe actual Fetch/XHR metadata during a timed local session, open shadow roots, accessible same-origin frames, CSS rules and Resource Timing. On external sites use the downloadable observer in a fresh anonymous authorized tab or import HAR. No remote browser service, full interception or cross-origin DOM access.</Typography>
      <Grid container spacing={1}>{[['Maximum observation rows',observerRows,setObserverRows,[300,1000,2000,3500,5000]],['Maximum DOM nodes',observerNodes,setObserverNodes,[6000,15000,30000,60000]],['Shadow / frame depth',observerDepth,setObserverDepth,[6,12,18,24]],['Resource Timing entries',observerResources,setObserverResources,[1200,2500,5000,10000]],['JSON items',observerJson,setObserverJson,[3000,15000,30000]],['String scan limit',observerString,setObserverString,[100000,500000,1000000]],['URL length',observerUrl,setObserverUrl,[2048,4096]],['Live observation seconds',observeSeconds,setObserveSeconds,[10,20,30,60]]].map(([label,value,setter,options])=><Grid item xs={12} sm={6} md={4} key={label}><TextField fullWidth size="small" select label={label} value={value} disabled={observing} onChange={e=>setter(Number(e.target.value))}>{options.map(n=><MenuItem key={n} value={n}>{n.toLocaleString()}</MenuItem>)}</TextField></Grid>)}</Grid>
      <FormControlLabel control={<Switch checked={cacheInventory} disabled={observing} onChange={e=>setCacheInventory(e.target.checked)}/>} label="Include current-origin cache URL metadata (fresh anonymous authorized tab only)"/>
      <Stack direction={{xs:'column',sm:'row'}} gap={1} flexWrap="wrap"><Button variant="outlined" disabled={!!busy||observing} onClick={observeCurrentTab}>Inspect current tab</Button><Button variant="outlined" color={observing?'warning':'primary'} onClick={observing?stopObservation:beginObservation}>{observing?'Stop & collect live evidence':`Observe current tab for ${observeSeconds}s`}</Button><Button variant="outlined" component="label" disabled={!!busy||observing}>Import HAR / observation JSON<input hidden type="file" accept=".har,.json,application/json" onChange={e=>{importCapture(e.target.files?.[0]);e.target.value='';}}/></Button><Button size="small" onClick={downloadObserver}>Download configured local observer</Button></Stack>
      <Typography variant="caption" color="text.secondary">The observer forwards existing calls unchanged, records request method and sanitized URL metadata, restores hooks, and downloads the report after the observation window. Query values, headers, bodies and cookies are not collected. Cache inventory does not read response bodies or export cache names. Closed shadow roots are not accessible.</Typography>
      {observing&&<Alert severity="info">Live observation active in this tab. Interact normally; stop when ready.</Alert>}
      {capture&&<><Alert severity="info">{capture.candidates.length} references · {capture.coverage.source} · {capture.coverage.shadows} open shadow roots · {capture.coverage.frames} accessible frames · Fetch hook {capture.coverage.fetchHook?'on':'off'} · XHR hook {capture.coverage.xhrHook?'on':'off'} · {capture.coverage.cacheKeys||0} cache entries examined</Alert><Stack direction="row" gap={1}><Button size="small" onClick={()=>saveJson(capture,'browser-evidence.json')}>Export sanitized evidence</Button><Button size="small" onClick={()=>setCapture(null)}>Clear evidence</Button></Stack></>}
    </Stack></Paper>
    {(inspection||capture||crawl)&&<Stack spacing={1}><Divider/><Typography variant="h6" fontWeight={800}>Discovered endpoint references ({allCandidates.length})</Typography>
      <Typography variant="body2" color="text.secondary">Documented and explicit GET references, including inferred request templates, are shown by default. References are not verified APIs. Test only endpoints intended for public read-only access. A successful JSON response does not grant permission for unrestricted use. Explicitly published JSON assets may be fetched during discovery; undocumented endpoint candidates are not automatically probed.</Typography>
      <Stack direction={{xs:'column',sm:'row'}} gap={1}><Chip label={`${allCandidates.filter(getCandidate).length} GET references`}/><Chip color="success" label={`${new Set([...Object.keys(checked).filter(k=>checked[k].classification==='anonymous-json'),...allCandidates.filter(c=>c.anonymousResponse==='anonymous-json').map(c=>c.url)]).size} anonymous JSON responses`}/></Stack>
      <TextField size="small" select label="Show endpoints" value={candidateView} onChange={e=>{setCandidateView(e.target.value);setVisibleCandidates(200);}}><MenuItem value="get">GET references (exclude metadata)</MenuItem><MenuItem value="verified">Verified anonymous JSON responses</MenuItem><MenuItem value="observed">Observed / attempted browser requests</MenuItem><MenuItem value="all">All references and metadata</MenuItem></TextField>
      <TextField size="small" label="Filter candidates" value={filter} onChange={e=>{setFilter(e.target.value);setVisibleCandidates(200);}}/>
      {candidates.length===0&&<Typography color="text.secondary">No matching endpoints. A page may not publish any anonymous data API. Inspect coverage or provide the URL of a published OpenAPI JSON document.</Typography>}
      <Box sx={{maxHeight:420,overflow:'auto'}}><Stack spacing={1}>{candidates.slice(0,visibleCandidates).map(c=><Paper key={candidateKey(c)} variant="outlined" sx={{p:1.2}}><Stack direction={{xs:'column',sm:'row'}} alignItems={{sm:'center'}} gap={1} justifyContent="space-between"><Box sx={{minWidth:0}}><Typography variant="body2" fontWeight={700} sx={{overflowWrap:'anywhere'}}>{c.urlTemplate||c.url}</Typography><Typography variant="caption" color="text.secondary" sx={{overflowWrap:'anywhere',display:'block'}}>{c.evidence} · {c.method} · {c.confidence} confidence · {c.verification} · {c.sourceUrl}</Typography><Chip size="small" label={category(c)}/>{c.urlTemplate&&<Chip size="small" label={`${c.parameters.length} parameters${c.requestComplete?'':' · input required'}`}/>}{checked[c.url]&&getCandidate(c)&&<Chip size="small" color={checked[c.url].classification==='anonymous-json'?'success':'default'} label={`${checked[c.url].classification} · HTTP ${checked[c.url].status}`}/>}{c.anonymousResponse==='anonymous-json'&&<Chip size="small" color="success" label={c.evidence==='Successful anonymous request'?'Anonymous JSON · tested URL':'Anonymous JSON · published asset'}/>}{c.status!=null&&<Chip size="small" label={`HTTP ${c.status}`}/>}{c.queryParameters?.length>0&&<Typography variant="caption" display="block">Query keys (values omitted): {c.queryParameters.join(', ')}</Typography>}{c.evidenceSources?.length>1&&<Typography variant="caption" display="block">{c.evidenceSources.length} evidence sources</Typography>}</Box><Stack direction="row" gap={1}><Button size="small" variant="outlined" disabled={!!busy||!/^https?:/.test(c.url)||!getCandidate(c)} onClick={()=>c.urlTemplate?selectDefinition(c):loadCandidate(c.url)}>{c.urlTemplate?'Configure GET':'Load GET'}</Button><Button size="small" disabled={!!busy||!!c.urlTemplate||!/^https?:/.test(c.url)||!getCandidate(c)} onClick={()=>{if(window.confirm("Confirm this endpoint is intended for anonymous public read-only access. Send one GET request without credentials?"))run('verify',c.url);}}>Test public GET</Button></Stack></Stack></Paper>)}</Stack></Box>{candidates.length>visibleCandidates&&<Button onClick={()=>setVisibleCandidates(n=>n+200)}>Show more ({Math.min(visibleCandidates,candidates.length)} / {candidates.length})</Button>}
    </Stack>}
  </Stack></GlassCard>;
}
