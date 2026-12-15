// Shared bounded settings. Target GET attempts include redirects; DNS is counted separately.
export const clampInt=(value,min,max,fallback)=>{
  if(value===undefined||value===null||value==='')return fallback;
  const n=Number(value);return Number.isFinite(n)?Math.min(max,Math.max(min,Math.floor(n))):fallback;
};
export function inspectorLimits(opts={}){
  return {maxPages:clampInt(opts.maxPages,1,20,8),maxDepth:clampInt(opts.maxDepth,0,6,3),
    scriptLimit:clampInt(opts.scriptLimit,1,36,8),mapLimit:clampInt(opts.mapLimit,0,6,3),
    dataLimit:clampInt(opts.dataLimit,0,10,4),frameLimit:clampInt(opts.frameLimit,0,6,3),
    requestLimit:clampInt(opts.requestLimit,4,40,32),responseBytes:clampInt(opts.responseBytes,250_000,2_000_000,1_000_000),
    totalBytes:clampInt(opts.totalBytes,1_000_000,12_000_000,8_000_000),
    contentChars:clampInt(opts.contentChars,20_000,500_000,100_000)};
}
