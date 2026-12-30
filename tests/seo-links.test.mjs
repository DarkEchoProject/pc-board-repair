import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import vm from "node:vm";
import { boardPath, fileKey, mergeBoards, normalizeBoards } from "../src/board-catalog.js";
import { buildBoardReferences } from "../src/board-reference.js";
import { renderBoardPage } from "../src/board-reference-page.js";

const read = file => fs.readFileSync(new URL("../public/" + file, import.meta.url), "utf8");
const boards = mergeBoards(...["boards", "boards-large"].map(
  name => normalizeBoards(JSON.parse(read("data/" + name + ".json")))));
const urls = new Set([...read("sitemap.xml").matchAll(/<loc>https:\/\/pcbrlab.com([^<]+)<\/loc>/g)].map(m => m[1]));

test("BIOS companies and RAM diagnosis have direct, crawlable links", () => {
  const html = read("bios/index.html");
  const companies = [...urls].filter(url => url.startsWith("/bios/company?brand="));
  assert.equal(companies.length, 29);
  for (const url of companies) assert.ok(html.includes('href="' + url + '"'), url);
  assert.ok(read("diagnostics/index.html").includes('href="/diagnostics/ram-vdimm-spd-diagnosis"'));
});

test("all boards can be reached from company examples without the directory", t => {
  const refs = buildBoardReferences(boards, []);
  const groups = Map.groupBy(boards, b => b.brand.trim().toLowerCase());
  const reached = new Set();
  let max = 0;
  for (const group of groups.values()) {
    const index = new Map(group.map(b => [boardPath(b), b]));
    const queue = group.slice(0, 8).map(b => [b, 1]);
    for (const [b, depth] of queue) {
      const path = boardPath(b);
      if (reached.has(path)) continue;
      reached.add(path);
      max = Math.max(max, depth);
      const ref = refs.get(fileKey(b.file));
      const html = renderBoardPage(b, ref);
      for (const link of ref.browse || []) {
        assert.ok(index.has(link.path) && urls.has(link.path) && link.path !== path);
        assert.ok(html.includes('href="' + link.path + '"'));
        queue.push([index.get(link.path), depth + 1]);
      }
    }
  }
  assert.equal(reached.size, boards.length);
  assert.ok(max <= 7);
  t.diagnostic(reached.size + " boards, max clicks from company: " + max);
});

test("issue form retains same-site source and legacy links without sensitive query values", () => {
  function source(referrer, search = "") {
    const field = { maxLength:500, value:"", addEventListener() {} };
    const location = new URL("https://pcbrlab.com/contact" + search + "#site-issue");
    vm.runInNewContext(read("site-issue.js"), {
      URL, URLSearchParams, location,
      document:{ referrer, getElementById:() => field, querySelector:() => ({href:"https://pcbrlab.com/contact"}) },
    });
    return field.value;
  }
  assert.equal(source("https://pcbrlab.com/boardview/item/a/b?code=x"),"https://pcbrlab.com/boardview/item/a/b");
  assert.equal(source("https://pcbrlab.com/bios/company?brand=HP&state=x"),"https://pcbrlab.com/bios/company?brand=HP");
  assert.equal(source("https://example.org/page"),"");
  assert.equal(source("", "?from=%2Fbios%2F"),"https://pcbrlab.com/bios/");
});
