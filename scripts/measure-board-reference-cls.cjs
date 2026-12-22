// Measure layout-shift attribution in local workerd or an isolated Cloudflare Preview.
const fs=require("node:fs"),os=require("node:os"),path=require("node:path"),assert=require("node:assert/strict");
const {spawn}=require("node:child_process");
const args=process.argv.slice(2),arg=n=>{const i=args.indexOf(n);return i<0?"":args[i+1]||"";};
const base=arg("--base")||"http://127.0.0.1:8768",u=new URL(base),out=arg("--out"),runs=Number(arg("--runs")||2);
const cloud=args.includes("--cloud-preview");
if(cloud){assert(/^bvr-cls-[a-f0-9]{8}-pc-board-repair\.[a-z0-9-]+\.workers\.dev$/.test(u.hostname));assert.equal(u.protocol,"https:");}
else{assert.equal(u.hostname,"127.0.0.1");assert.equal(u.protocol,"http:");}
assert(out&&fs.existsSync(path.dirname(out)));assert(!fs.existsSync(out),"Output already exists");
assert(Number.isInteger(runs)&&runs>=1&&runs<=5);
const shots=arg("--screenshots");if(shots)assert(fs.existsSync(shots)&&fs.statSync(shots).isDirectory());
const paths=[
 "/boardview/item/1sdmxdi/asrock-asrock-h410m-hdv-70-mxbd60-a01-fz",
 "/boardview/item/1d4aj55/asrock-asrock-h81m-vg4-r3-r3-01-70-mxb1j0-a03-fz",
 "/boardview/item/syoft8/asus-asus-x570-taichi-80-mxba80-b01-rev1-05-fz",
 "/boardview/item/y26pa1/hp-stream-notebook-11-da0y0hmb6f0"
];
const profile=fs.mkdtempSync(path.join(os.tmpdir(),"pcbr-cls-trace-"));
const edge=process.env.EDGE_PATH||"C:\\Program Files (x86)\\Microsoft\\Edge\\Application\\msedge.exe";
const child=spawn(edge,["--headless=new","--disable-gpu","--disable-background-networking","--disable-component-update",
 "--disable-sync","--disable-extensions","--no-first-run","--no-default-browser-check",
 "--host-resolver-rules=MAP * ~NOTFOUND, EXCLUDE 127.0.0.1, EXCLUDE "+u.hostname,
 "--remote-debugging-port=0","--user-data-dir="+profile,"about:blank"],{stdio:"ignore",windowsHide:true});
const pause=ms=>new Promise(r=>setTimeout(r,ms));let ws,serial=0,pending=new Map(),blocked=0;
const requestedPaths=new Set(),fullCatalogRequests=[];
async function call(method,params={}){return new Promise((resolve,reject)=>{
 const id=++serial,timer=setTimeout(()=>{pending.delete(id);reject(Error("CDP timeout "+method));},20000);
 pending.set(id,{resolve,reject,timer});ws.send(JSON.stringify({id,method,params}));
});}
async function ev(expression){const r=await call("Runtime.evaluate",{expression,returnByValue:true,awaitPromise:true});
 if(r.exceptionDetails)throw Error(r.exceptionDetails.text);return r.result.value;}
const traceInit="window.__bvrTrace=[];try{new PerformanceObserver(list=>{for(const e of list.getEntries()){if(e.hadRecentInput)continue;"+
 "const rect=r=>({x:Math.round(r.x),y:Math.round(r.y),w:Math.round(r.width),h:Math.round(r.height)});"+
 "window.__bvrTrace.push({v:e.value,t:Math.round(e.startTime),sources:(e.sources||[]).map(s=>{let n=s.node;"+
 "if(n&&n.nodeType!==1)n=n.parentElement;return {node:n?(n.tagName.toLowerCase()+(n.id?'#'+n.id:'')+(typeof n.className==='string'?'.'+n.className.trim().replace(/\\s+/g,'.'):'')):'unknown',"+
 "previous:rect(s.previousRect),current:rect(s.currentRect)}})});}}).observe({type:'layout-shift',buffered:true});}catch(e){}";
async function ready(expression){for(let i=0;i<250;i++){try{if(await ev(expression))return;}catch{}await pause(100);}throw Error("Page readiness timeout: "+expression);}
(async()=>{try{
 const portFile=path.join(profile,"DevToolsActivePort");for(let i=0;i<160&&!fs.existsSync(portFile);i++)await pause(150);
 assert(fs.existsSync(portFile),"Edge DevTools unavailable");
 const port=fs.readFileSync(portFile,"utf8").split(/\r?\n/)[0];
 const pages=await(await fetch("http://127.0.0.1:"+port+"/json/list")).json();
 ws=new WebSocket(pages.find(p=>p.type==="page").webSocketDebuggerUrl);
 await new Promise((r,j)=>{ws.onopen=r;ws.onerror=j;});
 ws.onmessage=e=>{const m=JSON.parse(e.data);if(m.id){const p=pending.get(m.id);if(p){clearTimeout(p.timer);pending.delete(m.id);m.error?p.reject(Error(m.error.message)):p.resolve(m.result);}return;}
  if(m.method==="Fetch.requestPaused"){const {requestId,request}=m.params;let a;try{a=new URL(request.url);}catch{}
   if(!a||a.origin!==u.origin){blocked++;call("Fetch.failRequest",{requestId,errorReason:"BlockedByClient"}).catch(()=>{});return;}
   requestedPaths.add(a.pathname);
   if(/^\/data\/(?:boards(?:-large)?|bios)\.json$/i.test(a.pathname))fullCatalogRequests.push(a.pathname);
   if(a.pathname.startsWith("/api/")||a.pathname==="/data/videos.json"){let body=a.pathname==="/api/auth/me"?{user:null}:a.pathname==="/api/site/notice"?{enabled:false}:a.pathname==="/data/videos.json"?[]:{};
    call("Fetch.fulfillRequest",{requestId,responseCode:200,responseHeaders:[{name:"content-type",value:"application/json"}],body:Buffer.from(JSON.stringify(body)).toString("base64")}).catch(()=>{});return;}
   call("Fetch.continueRequest",{requestId}).catch(()=>{});
  }
 };
 await call("Page.enable");await call("Runtime.enable");await call("Network.enable");
 await call("Fetch.enable",{patterns:[{urlPattern:"*",requestStage:"Request"}]});
 await call("Page.addScriptToEvaluateOnNewDocument",{source:traceInit});
 await call("Page.navigate",{url:base+paths[0]});
 await ready("location.origin==="+JSON.stringify(u.origin)+" && !!document.querySelector('.bvr-hero')");
 let results=[],serialNav=0;
 for(let run=0;run<runs;run++)for(const width of [320,390,768,1440]){
  await call("Emulation.setDeviceMetricsOverride",{width,height:900,deviceScaleFactor:1,mobile:width<=390});
  for(let index=0;index<paths.length;index++)for(const lang of ["ar","en"]){
   await ev("localStorage.setItem('pcbr-language',"+JSON.stringify(lang)+");true");
   const q="?trace="+(++serialNav);await call("Page.navigate",{url:base+paths[index]+q});
   await ready("location.search==="+JSON.stringify(q)+" && document.readyState==='complete' && !!document.querySelector('.bvr-hero') && document.documentElement.lang==="+JSON.stringify(lang));
   await pause(1200);
   const shifts=await ev("window.__bvrTrace||[]");let cls=0,max=0,first=0,last=0;
   for(const e of shifts){if(!first||e.t-last>1000||e.t-first>5000){first=e.t;cls=0;}cls+=e.v;last=e.t;max=Math.max(max,cls);}
   results.push({run,width,index,lang,cls:max,shifts});
   if(shots&&run===0&&lang==="ar"&&index<3&&[390,768,1440].includes(width)){
    const box=await ev("({w:innerWidth,h:document.documentElement.scrollHeight})");
    const shot=await call("Page.captureScreenshot",{format:"png",fromSurface:true,captureBeyondViewport:true,clip:{x:0,y:0,width:box.w,height:box.h,scale:1}});
    fs.writeFileSync(path.join(shots,"cloud-sample-"+(index+1)+"-"+width+"-ar.png"),Buffer.from(shot.data,"base64"));
   }
  }
 }
 fs.writeFileSync(out,JSON.stringify({runtime:(cloud?"Cloudflare isolated preview":"local workerd")+"; external requests blocked; API stubbed",blocked,requestedPaths:[...requestedPaths],fullCatalogRequests,results},null,2));
 const summary=[320,390,768,1440].map(width=>({width,max:Math.max(...results.filter(r=>r.width===width).map(r=>r.cls))}));
 console.log(JSON.stringify({cases:results.length,summary,out}));
 assert.equal(fullCatalogRequests.length,0,"Full catalog requested by BoardView page");
 if(args.includes("--assert-target"))assert(results.every(r=>r.cls<=0.1),"CLS target exceeded");
}finally{if(ws)ws.close();child.kill();await pause(1000);const p=path.resolve(profile);assert.equal(path.dirname(p),path.resolve(os.tmpdir()));assert(path.basename(p).startsWith("pcbr-cls-trace-"));try{fs.rmSync(p,{recursive:true,force:true,maxRetries:5,retryDelay:300});}catch{}}})().catch(e=>{console.error(e);process.exitCode=1;});
