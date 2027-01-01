import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import {extractFacts,boardGuide,faqHtml,enrichBiosGuide} from "../src/file-content.js";
import {mergeBoards,normalizeBoards,fileKey,boardPath} from "../src/board-catalog.js";
import {buildBoardReferences,boardDisplayIdentity} from "../src/board-reference.js";
import {renderBoardPage} from "../src/board-reference-page.js";
const facts=file=>extractFacts({file});
test("only unambiguous standard board numbers and explicit revisions",()=>{
  for(const id of ["LA-F991P","LA-6841P","DA0Y0HMB6F0","60MB17EB-MB0A01","70-MXGID0-A02"])
    assert.equal(facts("sample-"+id+".zip").number.value,id);
  for(const file of ["17863-1_MB.brd","LA-F991.brd","XLA-F991P.brd","LA-F991P-LA-A901P.zip","DA0Y0HMB.zip"])
    assert.equal(facts(file).number.value,"",file);
  for(const file of ["X-1.02.zip","R1.0.brd","Rev1.0-Rev2.0.zip","Rev A/B.brd","Rev 1.2 & 1.6.brd","Rev 1.0_2.0.zip","Rev1.02.3.brd","BIOS-Ver1.2.zip","Preview1.0.zip"])
    assert.equal(facts(file).revision.value,"",file);
  assert.equal(facts("board_VER-2.02.fz").revision.value,"2.02");
  assert.equal(facts("board-Rev.F.brd").revision.value,"F");
  assert.equal(extractFacts({file:"Rev1.2.brd",model:"Rev1.6"}).revision.value,"");
  assert.equal(extractFacts({file:"Rev1.2.brd",revision:"Rev 1.6"}).revision.source,"catalog");
});
function check(html){
  assert.equal(html.match(/<h1\b/g)?.length,1);
  assert.equal(html.match(/id="file-faq"/g)?.length,1);
  const schema=[...html.matchAll(/<script type="application\/ld\+json">([\s\S]*?)<\/script>/g)].map(m=>JSON.parse(m[1])).find(o=>o["@type"]==="FAQPage");
  assert.equal(schema.mainEntity.length,3);
  const rows=html.split('id="file-faq"')[1].split("</section>")[0];
  assert.equal(rows.match(/<summary>/g).length,3);
  assert.match(rows,/href="\/(?:diagnostics|component-testing)\//);
  return schema.mainEntity.map(q=>q.name);
}
test("all pages have unique titles, valid FAQ and unchanged paths, distinct examples",()=>{
  const boards=mergeBoards(...["boards","boards-large"].map(n=>normalizeBoards(JSON.parse(fs.readFileSync("public/data/"+n+".json")))));
  const refs=buildBoardReferences(boards,[]), titles=new Set(), intros=new Set(),questions=new Set();
  const samples={d27kml:"brd","5c9fqm":"fz","1al2x85":"tvw","1usc29":"archive",yxslaz:"missing","1wpm2a0":"variants"};
  for(const b of boards){
    const key=fileKey(b.file),ref=refs.get(key),html=renderBoardPage(b,ref);
    const qs=check(html);
    assert.ok(html.includes('rel="canonical" href="https://pcbrlab.com'+boardPath(b)+'"'));
    titles.add(html.match(/<title>(.*?)<\/title>/)[1]);
    if(samples[key]){
      const g=boardGuide(b,boardDisplayIdentity(b),ref);
      assert.equal(g.link,samples[key]);
      intros.add(g.intro);questions.add(qs.join(" "));
      if(g.link==="variants")assert.match(g.alternate.path,/rev-1-6$/);
    }
  }
  assert.equal(titles.size,boards.length);
  assert.equal(intros.size,6);assert.equal(questions.size,6);
});
test("BIOS generation is repeatable and does not replace firmware links",()=>{
  const html=fs.readFileSync("public/bios/models/dell-optiplex-780.html","utf8");
  const name="Dell OptiPlex 780 — E93839 / GA0402";
  const page=enrichBiosGuide(html,name);
  assert.equal(page,enrichBiosGuide(page,name));
  assert.match(check(page)[0],/ZIP/);
  assert.ok(page.includes(html.match(/class="biosDownload" href="[^"]+"/)[0]));
});
test("escape HTML and inline JSON separately",()=>{
  const attack="</script><img src=x>";
  const html=faqHtml({link:"brd",questions:[[attack,attack]]});
  assert.ok(!html.includes("<img"));assert.ok(html.includes("&lt;img"));
  assert.equal(JSON.parse(html.split('ld+json">')[1].split("</script>")[0]).mainEntity[0].name,attack);
});
