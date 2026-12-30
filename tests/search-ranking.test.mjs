import test from "node:test";
import assert from "node:assert/strict";
import { archiveStem, indexSearchFields, prepareQuery, rankSearchFields } from "../public/search-ranking.js";
const score=(identities, context, query)=>rankSearchFields(indexSearchFields(identities,context),prepareQuery(query));
test("board number ignores case and separators",()=>{
  for(const q of ["LA-7321P","la 7321p","LA_7321P","la7321p"]) assert.equal(score(["LA-7321P"],[],q),10000);
});
test("exact record ranks ahead of longer and partial identifiers",()=>{
  assert.ok(score(["MS-7860"],[],"ms7860") > score(["HP MS-7860 REV 1.2"],[],"ms7860"));
  assert.ok(score(["HP MS-7860 REV 1.2"],[],"ms7860") > score(["MS-78601"],[],"ms7860"));
});
test("archive filename and stem retain distinction between revisions",()=>{
  assert.equal(archiveStem("MS-7860 Rev 1.2.zip"),"MS-7860 Rev 1.2");
  assert.equal(score(["MS-7860 Rev 1.2"],[],"ms7860 rev 1.2"),10000);
  assert.equal(score(["MS-7860 Rev 1.6"],[],"ms7860 rev 1.2"),0);
});
test("mixed terms and unrelated content",()=>{
  assert.ok(score(["H81M-VG4"],["ASRock"],"ASRock H81M-VG4")>0);
  assert.equal(score(["H81M-VG4"],["ASRock"],"Dell H81M-VG4"),0);
  assert.equal(score(["H81M-VG4"],[],""),0);
});
test("Arabic normalization and full-width forms",()=>{
  assert.equal(score(["بِيُوس"],[],"بيوس"),10000);
  assert.equal(score(["ＬＡ－７３２１Ｐ"],[],"la7321p"),10000);
});

test("BIOS search link stays inside site and selects its company", async()=>{
  const fs=await import("node:fs/promises");
  const source=await fs.readFile(new URL("../public/site-search.js",import.meta.url),"utf8");
  // The browser uses root-relative imports; point the fixture at the same local modules.
  const executable=source.replace(/ from "\/([^"]+)"/g,(_,path)=>" from "+JSON.stringify(new URL("../public/"+path,import.meta.url).href));
  const oldFetch=globalThis.fetch;
  globalThis.window={};
  globalThis.fetch=async path=>{
    assert.equal(path,"/data/bios.json");
    return new Response(JSON.stringify([{brand:"ASUS",file:"X441NC.zip",sha256:"a".repeat(64),download_url:"https://github.com/DarkEchoProject/pc-board-repair/releases/download/bios/X441NC.zip"}]));
  };
  try {
    await import("data:text/javascript;base64,"+Buffer.from(executable).toString("base64"));
    const result=await window.PCBRSiteSearch.search("X441NC",{type:"bios"});
    assert.equal(result[0].url,"/bios/?q=X441NC.zip&brand=ASUS");
    const refs=await window.PCBRSiteSearch.search("MS-7860",{type:"bios"});
    assert.ok(refs.some(item=>item.url==="/bios/models/hp-prodesk-400-ms-7860"));
  } finally {
    globalThis.fetch=oldFetch;
    delete globalThis.window;
  }
});
