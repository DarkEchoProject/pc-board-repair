import test from "node:test";
import assert from "node:assert/strict";
import { boardPath, fileKey } from "../src/board-catalog.js";
import { boardDisplayIdentity, boardModelSearch, buildBoardReferences, approvedBoardExtras,
  confirmedBoardIdentity, safeBiosUrl, safeOriginalVideo } from "../src/board-reference.js";
import { renderBoardPage } from "../src/board-reference-page.js";
import { priorityBoardPages } from "../src/seo-priority.js";
import { buildBoardDetails } from "../scripts/board-detail-build.mjs";
import { readBoardDetail } from "../src/board-details.js";

const sha="a".repeat(64), biosSha="b".repeat(64);
const url="https://github.com/DarkEchoProject/pc-board-repair/releases/download/bios/test.zip";
const board={brand:"ASRock",model:"ASROCK H410M-HDV",board:"B1",revision:"1.0",file:"a.fz",sha256:sha,image:"asrock-h410m-hdv.webp"};
const other={...board,file:"b.fz",revision:"2.0",image:"missing.webp"};
const bios={brand:"ASRock",file:"ASROCK H410M-HDV BIOS.zip",sha256:biosSha,download_url:url};
test("model search finds candidates without declaring compatibility",()=>{
  const refs=buildBoardReferences([board,other],[bios,{...bios,brand:"ASUS"}],{imageFiles:new Set([board.image])});
  const ref=refs.get(fileKey(board.file));
  assert.equal(boardModelSearch(board),"H410M-HDV");assert.equal(ref.searchBios.length,1);
  assert.equal(ref.verifiedBios.length,0);assert.equal(ref.image,board.image);
  assert.equal(ref.related[0].path,boardPath(other));assert.equal(ref.related[0].revision,"2.0");
  assert.equal(refs.get(fileKey(other.file)).image,"");
});
test("no image, metrics or links are invented for incomplete records",()=>{
  const bare={brand:"Unknown",file:"empty.fz",model:""};
  const ref=buildBoardReferences([bare],[]).get(fileKey(bare.file));
  assert.equal(ref.image,"");assert.equal(ref.searchBios.length,0);assert.equal(ref.related.length,0);
  const html=renderBoardPage(bare,ref);
  assert(!html.includes('class="bvr-photo"'));assert(!html.includes('id="bios-links"'));
  assert(!html.includes('id="technical"'));assert(!html.includes('id="related-boards"'));
  assert(html.includes('/download/'+fileKey(bare.file)));
});
test("model substrings and other brands do not match",()=>{
  const refs=buildBoardReferences([board],[{...bios,file:"H410M-HDV2.zip"},{...bios,brand:"ASUS"}]);
  assert.equal(refs.get(fileKey(board.file)).searchBios.length,0);
});
test("approved metrics and BIOS require evidence, exact source and complete hardware identity",()=>{
  const map=new Map([[biosSha,bios]]);
  const entry={publication_approved:true,evidence:"reviewed",source_sha256:sha,
    metrics:{components:10,pads:20,nets:5},bios:[{approved:true,evidence:"reviewed",sha256:biosSha,
      board_identity:{brand:board.brand,model:board.model,board:board.board,revision:board.revision}}]};
  const result=approvedBoardExtras(board,entry,map);
  assert.deepEqual(result.metrics,entry.metrics);assert.equal(result.verifiedBios.length,1);
  for(const bad of [{...entry,publication_approved:false},{...entry,evidence:""},{...entry,source_sha256:biosSha}]){
    assert.equal(approvedBoardExtras(board,bad,map).metrics,null);
  }
  assert.equal(confirmedBoardIdentity({...board,revision:""},entry.bios[0].board_identity),false);
  assert.equal(confirmedBoardIdentity(board,{...entry.bios[0].board_identity,revision:"2.0"}),false);
});
test("unsafe external URLs and videos are rejected",()=>{
  assert.equal(safeBiosUrl("https://github.com.evil.test/DarkEchoProject/pc-board-repair/releases/download/a/b"),"");
  assert.equal(safeBiosUrl("javascript:alert(1)"),"");assert.equal(safeBiosUrl(url),url);
  assert.equal(safeOriginalVideo("https://youtu.be/abc"),"https://youtu.be/abc");
  assert.equal(safeOriginalVideo("https://www.youtube.com.evil.test/watch?v=abc"),"");
});
test("X570 display correction is limited to the reviewed file and keeps its canonical path",()=>{
  const b={brand:"ASUS",model:"ASUS X570 Taichi",file:"ASUS-X570-Taichi-80-MXBA80-B01-Rev1.05-BDV-.FZ.rar",
    sha256:"90e41df17677eb55f20e538be758ce9c5311f5239bdeb9283c5c94341e674efd"};
  assert.equal(boardDisplayIdentity(b).brand,"ASRock");
  assert.equal(boardDisplayIdentity({...b,sha256:sha}).brand,"ASUS");
  const html=renderBoardPage(b,{}),canonical="https://pcbrlab.com"+boardPath(b);
  assert(html.includes(canonical));assert(html.includes("ASRock X570 Taichi"));
  assert(html.includes("/download/"+fileKey(b.file)));
});
test("render distinguishes search from verified compatibility and escapes untrusted text",()=>{
  const html=renderBoardPage({...board,model:'<script>alert(1)</script>'},{
    searchBios:[{file:"<img onerror=bad>",url}],verifiedBios:[],metrics:{components:1,pads:2,nets:3}});
  assert(html.includes("نتائج بحث بالموديل"));assert(!html.includes("توافق موثق"));
  assert(html.includes("&lt;img onerror=bad&gt;"));assert(!html.includes("<script>alert(1)</script>"));
});

test("derived detail shards carry the reference without changing the board or route", async()=>{
  const refs=buildBoardReferences([board,other],[bios],{imageFiles:new Set([board.image])});
  const shards=buildBoardDetails([board,other],[],{references:refs});
  const assets={fetch:async request=>{
    const bucket=new URL(request.url).pathname.match(/([a-f0-9]{2})\.json$/)[1];
    return new Response(JSON.stringify(shards[parseInt(bucket,16)]));
  }};
  const detail=await readBoardDetail(assets,fileKey(board.file));
  assert.deepEqual(detail.board,board);
  assert.deepEqual(detail.reference,refs.get(fileKey(board.file)));
  assert.equal(detail.reference.related[0].path,boardPath(other));
});

test("photo names must match whole model tokens",()=>{
  const candidate={...board,image:"asrock-h410m-hdv2.webp"};
  const ref=buildBoardReferences([candidate],[],{imageFiles:new Set([candidate.image])}).get(fileKey(candidate.file));
  assert.equal(ref.image,"");
});

test("photo names must match the manufacturer as well as the model",()=>{
  const candidate={...board,image:"asus-h410m-hdv.webp"};
  const ref=buildBoardReferences([candidate],[],{imageFiles:new Set([candidate.image])}).get(fileKey(candidate.file));
  assert.equal(ref.image,"");
});

test("the saved language is applied before styles and labels are available before paint",()=>{
  const html=renderBoardPage(board,{});
  const init=html.indexOf('localStorage.getItem("pcbr-language")');
  assert(init>0 && init<html.indexOf('rel="stylesheet"'));
  assert(html.includes('class="bvr-ar" lang="ar"'));
  assert(html.includes('class="bvr-en" lang="en"'));
  assert(html.includes('Download BoardView'));
});
test("a detail request fetches only its shard", async()=>{
  const calls=[];
  const key=fileKey(board.file);
  const assets={fetch:async request=>{
    calls.push(new URL(request.url).pathname);
    return new Response(JSON.stringify({[key]:{board}}));
  }};
  assert.deepEqual((await readBoardDetail(assets,key)).board,board);
  assert.equal(calls.length,1);
  assert.match(calls[0],/^\/data\/board-details\/[0-9a-f]{2}\.json$/);
});

test("existing priority notes and catalog suggestions remain linked in the new page",()=>{
  const [file, priority] = priorityBoardPages.entries().next().value;
  const html = renderBoardPage({...board,file}, {}, [other]);
  assert(html.includes(priority.sectionTitle));
  for (const [href] of priority.links) assert(html.includes('href="'+href+'"'));
  const normal = renderBoardPage(board, {}, [other]);
  assert(normal.includes('href="/boardview/directory"'));
  assert(normal.includes('href="'+boardPath(other)+'"'));
});
