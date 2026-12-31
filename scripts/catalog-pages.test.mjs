import test from "node:test";
import assert from "node:assert/strict";
import { chunks } from "./catalog-pages.mjs";
import { pageNumber,pageHref,pager } from "../src/catalog-pages.js";
import { renderBoardPage } from "../src/board-reference-page.js";

test("balanced pages cover every record exactly once", () => {
  for (const n of [1,49,50,100,101,199,200,201,5661,23284]) {
    const records = Array.from({length:n},(_,i)=>i);
    const pages = [...chunks(records)];
    assert.deepEqual(pages.flatMap(p=>p.items),records);
    assert.ok(pages.every(p=>p.items.length>=Math.min(n,50) && p.items.length<=100));
  }
});

test("company paging uses real links, omits page=1 and rejects invalid numbers", () => {
  const route = pageHref("boardview","ASUS",2);
  assert.equal(route,"/boardview/company?brand=ASUS&page=2");
  assert.equal(pageHref("bios","",2),"/bios/?page=2");
  assert.equal(pageHref("boardview","",2),"/boardview/directory?page=2");
  const nav = pager("boardview","ASUS",2,18);
  assert.ok(nav.includes('href="/boardview/company?brand=ASUS" rel="prev"'));
  assert.ok(nav.includes('href="/boardview/company?brand=ASUS&amp;page=3" rel="next"'));
  for (const suffix of ["0","-1","3","2.5","1&page=2","foo"]) {
    assert.equal(pageNumber(new URL("https://example.test/?page="+suffix),101),0);
  }
});

test("file links are HTML anchors and breadcrumb schema uses the manufacturer", () => {
  const fileLinks = Array.from({length:6},(_,i)=>({path:"/boardview/item/"+i+"/model",title:"Model "+i}));
  const html = renderBoardPage({file:"test.brd",brand:"ASUS",model:"Example"},{fileLinks});
  const section = html.split('id="related-files"')[1].split("</section>")[0];
  assert.equal(section.match(/<a href=/g).length,6);
  const list = JSON.parse(html.match(/<script type="application\/ld\+json">(.*?)<\/script>/s)[1]).breadcrumb.itemListElement;
  assert.equal(list[1].item,"https://pcbrlab.com/boardview/company?brand=ASUS");
  assert.ok(html.includes('href="/boardview/company?brand=ASUS">ASUS</a>'));
});
