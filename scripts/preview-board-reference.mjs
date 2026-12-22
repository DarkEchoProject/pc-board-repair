// Isolated, read-only HTTP preview. No Cloudflare bindings or external requests.
import fs from "node:fs";
import path from "node:path";
import http from "node:http";
import { fileURLToPath } from "node:url";
import { performance } from "node:perf_hooks";
import { boardPath, fileKey, mergeBoards, normalizeBoards } from "../src/board-catalog.js";
import { normalizeBiosCatalog } from "../public/bios/catalog-data.js";
import { buildBoardReferences, safeBiosUrl } from "../src/board-reference.js";
import { renderBoardPage } from "../src/board-reference-page.js";

const root = fileURLToPath(new URL("../", import.meta.url));
const publicDir = path.join(root, "public");
const args = process.argv.slice(2);
const arg = name => { const i=args.indexOf(name); return i < 0 ? "" : (args[i+1] || ""); };
const port = Number(arg("--port") || 8767);
if (!Number.isInteger(port) || port < 1024 || port > 65535) throw Error("Invalid port");
const read = file => JSON.parse(fs.readFileSync(file, "utf8").replace(/^\uFEFF/, ""));
const started = performance.now();
const data = path.join(publicDir, "data");
const boards = mergeBoards(...["boards.json","boards-large.json"].map(f => normalizeBoards(read(path.join(data,f)))));
const bios = normalizeBiosCatalog(read(path.join(data,"bios.json")));
const imageFiles = new Set(fs.readdirSync(path.join(publicDir,"images"),{withFileTypes:true}).filter(x=>x.isFile()).map(x=>x.name));
const approved = read(path.join(root,"scripts","board-reference-approved.json"));
const references = buildBoardReferences(boards,bios,{imageFiles,approved});
const byKey = new Map(boards.map(b=>[fileKey(b.file),b]));
// Phase 2 aggregates are attached in memory for private local review only.
let localMetrics = 0;
const phase2 = arg("--phase2");
if (phase2) {
  const records = new Map(read(path.join(phase2,"records.json")).map(r=>[r.id,r]));
  const shardDir = path.join(phase2,"review-shards");
  for (const file of fs.readdirSync(shardDir).filter(f=>/^part-\d+\.json$/.test(f))) {
    for (const row of read(path.join(shardDir,file))) {
      const rec=records.get(row.id), key=rec?.prior_key, board=byKey.get(key), ref=references.get(key);
      if (!board || !ref || row.identity_status!=="header_model_match" ||
          !/^[a-f0-9]{64}$/i.test(row.source_sha256 || "") ||
          row.source_sha256.toLowerCase()!==String(board.sha256 || "").toLowerCase() ||
          rec.identity?.file!==board.file ||
          !["components","pads","named_nets"].every(k=>Number.isSafeInteger(row[k])&&row[k]>=0)) continue;
      ref.metrics={components:row.components,pads:row.pads,nets:row.named_nets};
      localMetrics++;
    }
  }
}
const sampleKeys = ["1sdmxdi","1d4aj55","syoft8"];
const esc = value => String(value??"").replace(/[&<>"']/g,c=>({"&":"&amp;","<":"&lt;",">":"&gt;",'"':"&quot;","'":"&#39;"}[c]));
const types = {".css":"text/css; charset=utf-8",".js":"text/javascript; charset=utf-8",".svg":"image/svg+xml",
  ".png":"image/png",".webp":"image/webp",".jpg":"image/jpeg",".jpeg":"image/jpeg",".avif":"image/avif",".ico":"image/x-icon"};
const staticFiles = new Set(["style.css","boardview-extra.css","board-reference.css","board-reference.js","brand.css",
  "theme.css","theme.js","auth.css","site-logo.png","site-banner.jpg","logo.svg","favicon.ico"]);
const send = (res,code,type,body,head=false) => {
  res.writeHead(code,{"content-type":type,"cache-control":"no-store","x-content-type-options":"nosniff"});
  res.end(head ? undefined : body);
};
const addSiteStyles = html => html.replace("<head>",'<head><link rel="stylesheet" href="/brand.css"><link rel="stylesheet" href="/theme.css"><script defer src="/theme.js"></script>');
const server = http.createServer((req,res)=>{
  const head=req.method==="HEAD";
  if (req.method!=="GET" && !head) return send(res,405,"text/plain","Method not allowed");
  let url; try {url=new URL(req.url,"http://127.0.0.1:"+port);} catch {return send(res,400,"text/plain","Bad request",head);}
  if (url.origin!=="http://127.0.0.1:"+port) return send(res,400,"text/plain","Bad request",head);
  const p=url.pathname;
  if (p==="/") {res.writeHead(302,{location:"/__samples"});return res.end();}
  if (p==="/__samples") {
    const noPhoto=boards.find(b=>!references.get(fileKey(b.file))?.image);
    const minimal=boards.find(b=>{const r=references.get(fileKey(b.file));return r&&!r.image&&!r.searchBios.length&&!r.related.length&&!r.metrics;});
    const examples=[...sampleKeys.map(k=>byKey.get(k)),noPhoto,minimal].filter(Boolean);
    const links=examples.map(b=>'<li><a href="'+esc(boardPath(b))+'">'+esc(references.get(fileKey(b.file))?.searchTerm || b.model || b.file)+'</a></li>').join("");
    return send(res,200,"text/html; charset=utf-8",'<!doctype html><html><meta charset="utf-8"><title>Local preview</title><h1>BoardView preview</h1><ul>'+links+'</ul></html>',head);
  }
  const m=p.match(/^\/boardview\/item\/([a-z0-9]+)(?:\/[^/]*)?\/?$/i);
  if (m) {
    const board=byKey.get(m[1].toLowerCase());
    if (!board) return send(res,404,"text/plain","Not found",head);
    const canonical=boardPath(board);
    if (p!==canonical) {res.writeHead(301,{location:canonical});return res.end();}
    return send(res,200,"text/html; charset=utf-8",addSiteStyles(renderBoardPage(board,references.get(fileKey(board.file)))),head);
  }
  if (p==="/bios/" || p==="/bios") {
    const q=String(url.searchParams.get("q")||"").toLowerCase().replace(/[^a-z0-9]+/g," ").trim();
    const found=q?bios.filter(b=>(" "+String(b.file).toLowerCase().replace(/[^a-z0-9]+/g," ")+" ").includes(" "+q+" ")).slice(0,20):[];
    const items=found.map(b=>'<li><a href="'+esc(safeBiosUrl(b.download_url))+'">'+esc(b.file)+'</a></li>').join("");
    return send(res,200,"text/html; charset=utf-8",'<!doctype html><html lang="ar" dir="rtl"><meta charset="utf-8"><title>BIOS</title><h1>نتائج البحث بالموديل</h1><p>النتائج لا تثبت التوافق.</p><ul>'+items+'</ul></html>',head);
  }
  if (p.startsWith("/download/") || p.startsWith("/downloads/")) return send(res,403,"text/plain; charset=utf-8","Download disabled in local preview.",head);
  let relative;
  try {relative=decodeURIComponent(p.slice(1));} catch {return send(res,400,"text/plain","Bad path",head);}
  const image=relative.startsWith("images/") && imageFiles.has(relative.slice(7)) && !/[\\\/]/.test(relative.slice(7));
  if (!staticFiles.has(relative) && !image) return send(res,404,"text/plain","Not found",head);
  const file=path.join(publicDir,relative);
  if (!fs.existsSync(file) || !fs.statSync(file).isFile()) return send(res,404,"text/plain","Not found",head);
  return send(res,200,types[path.extname(file).toLowerCase()]||"application/octet-stream",fs.readFileSync(file),head);
});
if (args.includes("--benchmark")) {
  const samples=sampleKeys.map(k=>byKey.get(k)).filter(Boolean);
  const run=withData=>{
    for(let i=0;i<300;i++)renderBoardPage(samples[i%samples.length],withData?references.get(fileKey(samples[i%samples.length].file)):{});
    const cpu=process.cpuUsage(), t=performance.now();let bytes=0;
    for(let i=0;i<6000;i++){const b=samples[i%samples.length];bytes+=Buffer.byteLength(renderBoardPage(b,withData?references.get(fileKey(b.file)):{}));}
    const used=process.cpuUsage(cpu);return {renders:6000,wallMs:Math.round(performance.now()-t),cpuMs:Math.round((used.user+used.system)/1000),htmlBytes:bytes};
  };
  console.log(JSON.stringify({scope:"local Node SSR, not Cloudflare CPU",withoutReferences:run(false),withReferences:run(true)}));
}
console.log(JSON.stringify({boards:boards.length,references:references.size,localMetrics,
  withPhotos:[...references.values()].filter(r=>r.image).length,withBiosSearch:[...references.values()].filter(r=>r.searchBios.length).length,
  withRelated:[...references.values()].filter(r=>r.related.length).length,buildMs:Math.round(performance.now()-started),
  samples:sampleKeys.map(k=>byKey.get(k)).filter(Boolean).map(b=>boardPath(b))}));
server.listen(port,"127.0.0.1",()=>console.log("Local preview http://127.0.0.1:"+port+"/__samples"));
