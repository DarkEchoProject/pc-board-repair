import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import { boardPath, fileKey, normalizeBoards, mergeBoards } from "../src/board-catalog.js";
import { buildBoardReferences, boardDisplayIdentity, shortModel } from "../src/board-reference.js";
import { renderBoardPage } from "../src/board-reference-page.js";
import { priorityBoardPages } from "../src/seo-priority.js";
import { normalizeBiosCatalog } from "../public/bios/catalog-data.js";

const read = f => fs.readFileSync(new URL("../" + f, import.meta.url),"utf8");
const catalog = n => JSON.parse(read("public/data/" + n + ".json"));
test("catalog identities, file facts, peer evidence and unique board metadata", t => {
  const boards = mergeBoards(...["boards","boards-large"].map(n=>normalizeBoards(catalog(n))));
  const refs = buildBoardReferences(boards,normalizeBiosCatalog(catalog("bios")),{
    imageFiles:new Set(fs.readdirSync(new URL("../public/images/",import.meta.url))),
    approved:JSON.parse(read("scripts/board-reference-approved.json")),
  });
  const routes = new Set([...read("public/sitemap.xml").matchAll(/<loc>https:\/\/pcbrlab.com([^<]+)/g)].map(m=>m[1]));
  const titles = new Map(), descriptions = new Map(), old = new Map();
  const pairs = {same:0, different:0, unknown:0};
  let thin = 0, variants = 0, longest = 0;
  for (const b of boards) {
    const key = fileKey(b.file), ref = refs.get(key), path = boardPath(b);
    const display = boardDisplayIdentity(b);
    const original = priorityBoardPages.get(b.file)?.title || display.brand + " " + shortModel(display);
    old.set(original,(old.get(original)||0)+1);
    const html = renderBoardPage(b,ref);
    const data = JSON.parse(html.match(/<script type="application\/ld\+json">(.*?)<\/script>/)[1]);
    const title = data.name, description = data.description;
    assert.ok(routes.has(path) && html.includes('rel="canonical" href="https://pcbrlab.com'+path+'"'));
    assert.ok(html.includes('href="/download/'+key+'"'));
    assert.equal(data.url,"https://pcbrlab.com"+path);
    assert.equal(data.breadcrumb.itemListElement[2].name,title);
    for (const [map, value] of [[titles,title],[descriptions,description]]) {
      assert.ok(value.trim());
      const normalized = value.normalize("NFKC").toLowerCase().trim();
      assert.ok(!map.has(normalized),JSON.stringify([value,map.get(normalized),b.file]));
      map.set(normalized,b.file);
    }
    if (ref.variantTitle) variants++;
    longest = Math.max(longest,title.length);
    if (!ref.metrics && !ref.image && !ref.searchBios.length && !ref.related.length) {
      thin++;
      assert.ok(html.includes("data-file-facts") && html.includes(b.file.split(".").pop().toUpperCase()));
      if (b.size_bytes) assert.ok(html.includes(b.size_bytes.toLocaleString("en-US")+" bytes"));
      if (b.sha256) assert.ok(html.includes(b.sha256));
    }
    if (ref.peer) {
      assert.ok(routes.has(ref.peer.path) && path !== ref.peer.path && html.includes("data-catalog-peer"));
      pairs[ref.peer.comparison]++;
    }
  }
  t.diagnostic(JSON.stringify({titles:titles.size,descriptions:descriptions.size,thin,variants,pairs,longest,
    priorGroups:[...old.values()].filter(n=>n>1).length}));
});
test("a missing hash never confirms a match and peer labels are escaped",()=>{
  const b={brand:"A", model:"Test", file:"a.zip"};
  const other={...b, file:"<img>.rar"};
  const ref=buildBoardReferences([b,other],[]).get(fileKey(b.file));
  assert.equal(ref.peer.comparison,"unknown");
  const html=renderBoardPage(b,ref);
  assert.ok(!html.includes("<img>") && html.includes("&lt;img&gt;"));
  assert.ok(!html.includes("Check the file with SHA-256"));
});
