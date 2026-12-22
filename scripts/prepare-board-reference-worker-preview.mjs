// Prepare an isolated local workerd sandbox. Never deploy this directory.
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { boardPath, fileKey, mergeBoards, normalizeBoards } from "../src/board-catalog.js";
import { normalizeBiosCatalog } from "../public/bios/catalog-data.js";
import { buildBoardReferences } from "../src/board-reference.js";

const root=fileURLToPath(new URL("../",import.meta.url)), pub=path.join(root,"public");
const out=path.join(root,".wrangler","board-reference-sandbox");
const args=process.argv.slice(2), i=args.indexOf("--phase2"), phase2=i>=0?args[i+1]:"";
if(fs.existsSync(out)){
  if(!args.includes("--refresh")||!fs.existsSync(path.join(out,"wrangler.toml"))||
     !fs.readFileSync(path.join(out,"wrangler.toml"),"utf8").includes('name = "pcbr-board-reference-local"'))
    throw Error("Sandbox already exists; use --refresh only for this generated sandbox.");
 }
const read=p=>JSON.parse(fs.readFileSync(p,"utf8").replace(/^\uFEFF/,""));
const data=path.join(pub,"data");
const boards=mergeBoards(...["boards.json","boards-large.json"].map(f=>normalizeBoards(read(path.join(data,f)))));
const bios=normalizeBiosCatalog(read(path.join(data,"bios.json")));
const imageFiles=new Set(fs.readdirSync(path.join(pub,"images"),{withFileTypes:true}).filter(x=>x.isFile()).map(x=>x.name));
const approved=read(path.join(root,"scripts","board-reference-approved.json"));
const refs=buildBoardReferences(boards,bios,{imageFiles,approved});
const byKey=new Map(boards.map(b=>[fileKey(b.file),b]));
let localMetrics=0;
if(phase2){
  const records=new Map(read(path.join(phase2,"records.json")).map(r=>[r.id,r]));
  const dir=path.join(phase2,"review-shards");
  for(const file of fs.readdirSync(dir).filter(f=>/^part-\d+\.json$/.test(f)))for(const row of read(path.join(dir,file))){
    const rec=records.get(row.id),key=rec?.prior_key,b=byKey.get(key),ref=refs.get(key);
    if(!b||!ref||row.identity_status!=="header_model_match"||!/^[a-f0-9]{64}$/i.test(row.source_sha256||"")||
       row.source_sha256.toLowerCase()!==String(b.sha256||"").toLowerCase()||rec.identity?.file!==b.file||
       !["components","pads","named_nets"].every(k=>Number.isSafeInteger(row[k])&&row[k]>=0))continue;
    ref.metrics={components:row.components,pads:row.pads,nets:row.named_nets};localMetrics++;
  }
}
const assets=path.join(out,"assets"), shards=path.join(assets,"data","board-details");
fs.mkdirSync(shards,{recursive:true});
const files=["style.css","boardview-extra.css","board-reference.css","board-reference.js","brand.css","auth.css",
  "auth-ui.js","i18n.js","i18n-extra.js","theme.css","theme.js","youtube-integration.js","site-notice.js","site-ads.css",
  "site-ads.js","tools-integration.js","site-logo.png","site-banner.jpg","logo.svg","favicon.ico"];
for(const f of files)if(fs.existsSync(path.join(pub,f)))fs.copyFileSync(path.join(pub,f),path.join(assets,f));
const selected=new Set(["1sdmxdi","1d4aj55","syoft8"]);
const bare=boards.find(b=>{const r=refs.get(fileKey(b.file));return r&&!r.image&&!r.searchBios.length&&!r.related.length&&!r.metrics;});
if(bare)selected.add(fileKey(bare.file));
for(const key of [...selected])for(const r of refs.get(key)?.related||[]){const m=r.path.match(/^\/boardview\/item\/([^/]+)/);if(m)selected.add(m[1]);}
const imageDir=path.join(assets,"images");fs.mkdirSync(imageDir,{recursive:true});
for(const key of selected){
  const image=refs.get(key)?.image;
  if(image&&imageFiles.has(image))fs.copyFileSync(path.join(pub,"images",image),path.join(imageDir,image));
}
const sourceShards=path.join(pub,"data","board-details");
for(const name of fs.readdirSync(sourceShards).filter(f=>/^[a-f0-9]{2}\.json$/.test(f))){
  const records=read(path.join(sourceShards,name));
  for(const [key,record] of Object.entries(records)){
    if(record.board && fileKey(record.board.file)===key && refs.has(key))record.reference=refs.get(key);
  }
  fs.writeFileSync(path.join(shards,name),JSON.stringify(records));
}
const config='name = "pcbr-board-reference-local"\nmain = "../../src/header-entry.js"\ncompatibility_date = "2026-10-02"\n'+
  '[assets]\ndirectory = "./assets"\nbinding = "ASSETS"\nrun_worker_first = ["/boardview/*", "/api/*", "/download/*", "/downloads/*"]\n'+
  '[[durable_objects.bindings]]\nname = "CHAT_ROOM"\nclass_name = "ChatRoom"\n'+
  '[[migrations]]\ntag = "local-v1"\nnew_sqlite_classes = ["ChatRoom"]\n';
fs.writeFileSync(path.join(out,"wrangler.toml"),config);
console.log(JSON.stringify({out,boards:boards.length,localMetrics,selectedImages:fs.readdirSync(imageDir).length,
  samples:["1sdmxdi","1d4aj55","syoft8"].map(k=>boardPath(byKey.get(k))),bare:bare?boardPath(bare):""}));
