// Local-only browser and HTTP checks for the isolated workerd preview.
const fs=require("node:fs"),os=require("node:os"),path=require("node:path"),assert=require("node:assert/strict");
const {spawn}=require("node:child_process"),{performance}=require("node:perf_hooks");
const args=process.argv.slice(2),arg=n=>{const i=args.indexOf(n);return i<0?"":args[i+1]||"";};
const base=arg("--base")||"http://127.0.0.1:8768", origin=new URL(base);
assert.equal(origin.hostname,"127.0.0.1");assert.equal(origin.protocol,"http:");
const out=arg("--out");assert(out&&fs.existsSync(out)&&fs.statSync(out).isDirectory(),"Existing output directory required");
const paths=[
 "/boardview/item/1sdmxdi/asrock-asrock-h410m-hdv-70-mxbd60-a01-fz",
 "/boardview/item/1d4aj55/asrock-asrock-h81m-vg4-r3-r3-01-70-mxb1j0-a03-fz",
 "/boardview/item/syoft8/asus-asus-x570-taichi-80-mxba80-b01-rev1-05-fz",
 "/boardview/item/y26pa1/hp-stream-notebook-11-da0y0hmb6f0"
];
const profile=fs.mkdtempSync(path.join(os.tmpdir(),"pcbr-worker-preview-"));
const edge=process.env.EDGE_PATH||"C:\\Program Files (x86)\\Microsoft\\Edge\\Application\\msedge.exe";
const child=spawn(edge,["--headless=new","--disable-gpu","--disable-background-networking","--disable-component-update",
 "--disable-sync","--disable-extensions","--no-first-run","--no-default-browser-check",
 "--host-resolver-rules=MAP * ~NOTFOUND, EXCLUDE 127.0.0.1","--remote-debugging-port=0","--user-data-dir="+profile,"about:blank"],
 {stdio:"ignore",windowsHide:true});
const pause=ms=>new Promise(r=>setTimeout(r,ms));
let ws,serial=0,pending=new Map(),blockedExternal=0,stubbed=0,exceptions=[],badResponses=[],failed=[];
async function call(method,params={}){return new Promise((resolve,reject)=>{
 const id=++serial,timer=setTimeout(()=>{pending.delete(id);reject(Error("CDP timeout "+method));},20000);
 pending.set(id,{resolve,reject,timer});ws.send(JSON.stringify({id,method,params}));
});}
async function ev(expression){const r=await call("Runtime.evaluate",{expression,returnByValue:true,awaitPromise:true});
 if(r.exceptionDetails)throw Error(r.exceptionDetails.text);return r.result.value;}
async function navigate(p,lang){
 await ev("localStorage.setItem('pcbr-language',"+JSON.stringify(lang)+");true");
 await call("Page.navigate",{url:base+p});
 for(let i=0;i<150;i++){try{if(await ev("location.pathname==="+JSON.stringify(p)+" && document.readyState==='complete' && !!document.querySelector('.bvr-hero') && document.documentElement.lang==="+JSON.stringify(lang)))return;}catch(_){}await pause(100);}
 throw Error("Navigation timeout "+p+" "+lang);
}
async function shot(name){const d=await ev("({w:innerWidth,h:document.documentElement.scrollHeight})");
 const r=await call("Page.captureScreenshot",{format:"png",fromSurface:true,captureBeyondViewport:true,clip:{x:0,y:0,width:d.w,height:d.h,scale:1}});
 fs.writeFileSync(path.join(out,name+".png"),Buffer.from(r.data,"base64"));}
async function httpBench(){
 const samples=[];
 for(const p of paths){const r=await fetch(base+p);assert.equal(r.status,200);await r.arrayBuffer();}
 const t=performance.now();
 await Promise.all(Array.from({length:10},async(_,worker)=>{
  for(let i=0;i<6;i++){const p=paths[(worker+i)%paths.length],t0=performance.now(),r=await fetch(base+p);
   const body=await r.text();assert.equal(r.status,200);assert(body.includes("bvr-hero"));samples.push(performance.now()-t0);}
 }));
 samples.sort((a,b)=>a-b);const q=x=>Math.round(samples[Math.ceil(x*samples.length)-1]*10)/10;
 return {requests:samples.length,concurrency:10,wallMs:Math.round(performance.now()-t),p50Ms:q(.5),p95Ms:q(.95)};
}
(async()=>{try{
 const portFile=path.join(profile,"DevToolsActivePort");
 for(let i=0;i<160&&!fs.existsSync(portFile);i++)await pause(150);
 assert(fs.existsSync(portFile),"Edge DevTools unavailable");
 const port=fs.readFileSync(portFile,"utf8").split(/\r?\n/)[0];
 const pages=await(await fetch("http://127.0.0.1:"+port+"/json/list")).json();
 ws=new WebSocket(pages.find(p=>p.type==="page").webSocketDebuggerUrl);
 await new Promise((r,j)=>{ws.onopen=r;ws.onerror=j;});
 ws.onmessage=e=>{const m=JSON.parse(e.data);
  if(m.id){const p=pending.get(m.id);if(p){clearTimeout(p.timer);pending.delete(m.id);m.error?p.reject(Error(m.error.message)):p.resolve(m.result);}return;}
  if(m.method==="Runtime.exceptionThrown")exceptions.push(m.params.exceptionDetails.text);
  if(m.method==="Network.responseReceived"&&m.params.response.status>=400)badResponses.push({url:m.params.response.url,status:m.params.response.status});
  if(m.method==="Network.loadingFailed"&&!m.params.canceled)failed.push(m.params.errorText);
  if(m.method==="Fetch.requestPaused"){
   const {requestId,request}=m.params;let u;try{u=new URL(request.url);}catch{}
   if(!u||u.origin!==origin.origin){blockedExternal++;call("Fetch.failRequest",{requestId,errorReason:"BlockedByClient"}).catch(()=>{});return;}
   if(u.pathname.startsWith("/api/")||u.pathname==="/data/videos.json"){
    stubbed++;let body={};if(u.pathname==="/api/auth/me")body={user:null};
    if(u.pathname==="/api/site/notice")body={enabled:false};
    if(u.pathname==="/data/videos.json")body=[];
    call("Fetch.fulfillRequest",{requestId,responseCode:200,responseHeaders:[{name:"content-type",value:"application/json"}],
      body:Buffer.from(JSON.stringify(body)).toString("base64")}).catch(()=>{});return;
   }
   call("Fetch.continueRequest",{requestId}).catch(()=>{});
  }
 };
 await call("Page.enable");await call("Runtime.enable");await call("Network.enable");
 await call("Fetch.enable",{patterns:[{urlPattern:"*",requestStage:"Request"}]});
 await call("Page.addScriptToEvaluateOnNewDocument",{source:
  "window.__bvrPerf={lcp:0,cls:0};try{new PerformanceObserver(l=>{for(const e of l.getEntries())window.__bvrPerf.lcp=e.startTime}).observe({type:'largest-contentful-paint',buffered:true});"+
  "new PerformanceObserver(l=>{for(const e of l.getEntries())if(!e.hadRecentInput)window.__bvrPerf.cls+=e.value}).observe({type:'layout-shift',buffered:true});}catch(e){}"});
 await call("Page.navigate",{url:base+paths[0]});await pause(500);
 const cases=[];
 for(const width of [320,390,768,1440]){
  await call("Emulation.setDeviceMetricsOverride",{width,height:900,deviceScaleFactor:1,mobile:width<=390});
  for(let index=0;index<paths.length;index++)for(const lang of ["ar","en"]){
   await navigate(paths[index],lang);await pause(300);
   const d=await ev("({width:innerWidth,scroll:document.documentElement.scrollWidth,height:document.documentElement.scrollHeight,lang:document.documentElement.lang,dir:document.documentElement.dir,"+
    "heading:document.querySelector('.bvr-hero h1')?.textContent,headingSize:getComputedStyle(document.querySelector('.bvr-hero h1')).fontSize,"+
    "photo:!!document.querySelector('.bvr-photo:not([hidden])'),photoLoaded:[...document.querySelectorAll('[data-bvr-photo]')].every(i=>i.complete&&i.naturalWidth>0),"+
    "metrics:!!document.querySelector('#technical'),bios:document.querySelectorAll('#bios-links .bvr-result-link').length,related:document.querySelectorAll('#related-boards a').length,"+
    "download:document.querySelector('.bvr-download')?.getAttribute('href'),canonical:document.querySelector('link[rel=canonical]')?.href,perf:window.__bvrPerf})");
   assert.equal(d.width,width,JSON.stringify(d));assert(d.scroll<=width,JSON.stringify({index,lang,...d}));
   assert.equal(d.dir,lang==="ar"?"rtl":"ltr");assert(d.photoLoaded,JSON.stringify(d));
   assert(d.download?.startsWith("/download/"));assert(d.canonical?.startsWith("https://pcbrlab.com/boardview/item/"));
   if(index===2)assert(d.heading.includes("ASRock X570 Taichi"));
   if(index===3){assert.equal(d.photo,false);assert.equal(d.metrics,false);assert.equal(d.bios,0);assert.equal(d.related,0);}
   cases.push({index,width,lang,...d});
   if((width===390||width===1440)&&lang==="ar"&&index<3)await shot("sample-"+(index+1)+"-"+width+"-ar");
  }
 }
 await call("Emulation.setDeviceMetricsOverride",{width:1440,height:900,deviceScaleFactor:1,mobile:false});
 await navigate(paths[0],"ar");
 await ev("document.querySelector('.bvr-language select').value='en';document.querySelector('.bvr-language select').dispatchEvent(new Event('change'));true").catch(()=>{});
 for(let i=0;i<100;i++){try{if(await ev("document.documentElement.lang==='en' && !!document.querySelector('.bvr-hero')"))break;}catch(_){}await pause(100);}
 assert.equal(await ev("document.querySelector('.bvr-download').innerText.trim()"),"Download BoardView");
 await pause(800);
 assert.equal(await ev("localStorage.getItem('pcbr-language')"),"en");
 await call("Page.reload");
 let reloaded=false;
 for(let i=0;i<150;i++){try{if(await ev("document.readyState==='complete' && document.documentElement.lang==='en' && localStorage.getItem('pcbr-language')==='en'")){reloaded=true;break;}}catch(_){}await pause(100);}
 assert(reloaded,"English did not persist after reload");
 await shot("sample-1-1440-en");
 const http=await httpBench();
 assert.equal(badResponses.length,0,JSON.stringify(badResponses));
 const result={runtime:"Wrangler local workerd; browser API calls stubbed and all external requests blocked",
  cases:cases.length,languageReload:"passed",http,blockedExternal,stubbed,exceptions,badResponses,failed,casesDetail:cases};
 fs.writeFileSync(path.join(out,"worker-browser-results.json"),JSON.stringify(result,null,2));
 console.log(JSON.stringify({cases:cases.length,http,blockedExternal,stubbed,exceptions:exceptions.length,badResponses:badResponses.length,failed:failed.length}));
}finally{if(ws)ws.close();child.kill();await pause(1200);
 const resolved=path.resolve(profile);assert.equal(path.dirname(resolved),path.resolve(os.tmpdir()));
 assert(path.basename(resolved).startsWith("pcbr-worker-preview-"));
 try{fs.rmSync(resolved,{recursive:true,force:true,maxRetries:5,retryDelay:300});}catch(_){}
}})().catch(e=>{console.error(e);process.exitCode=1;});
