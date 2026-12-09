import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import { boardPath, boardKey, boardCardPath, boardCard, fileKey, normalizeBoards, mergeBoards, normalizeSearchText, compactSearchText, fetchBoardCatalog, getInjectedBoard } from "../public/board-catalog.js";
import * as worker from "../src/board-catalog.js";
const read = name => JSON.parse(fs.readFileSync(new URL("../public/data/" + name, import.meta.url), "utf8").replace(/^\uFEFF/, ""));
const { origin } = JSON.parse(fs.readFileSync(new URL("../scripts/site-seo.json", import.meta.url), "utf8"));

function sitemapUrls(sitemap) {
  const seen = new Set();
  const urls = [...sitemap.matchAll(/<loc>([^<]+)<\/loc>/g)].map(([, value]) => {
    const text = value.replace(/&amp;/g, "&");
    const url = new URL(text);
    assert.equal(url.origin, origin, "noncanonical sitemap host or scheme");
    assert.ok(!url.username && !url.password && !url.hash && url.href === text, "noncanonical sitemap URL");
    assert.doesNotMatch(url.pathname, /^\/(?:api|downloads?|admin|login|404)(?:\/|$)|\.html$/i, "obsolete sitemap URL");
    assert.ok(!seen.has(url.href), "duplicate sitemap URL");
    seen.add(url.href);
    return url;
  });
  assert.ok(urls.length > 0, "empty sitemap");
  return urls;
}

test("sitemap rejects legacy hosts, duplicates, and obsolete routes", () => {
  const loc = url => "<loc>" + url + "</loc>";
  assert.throws(() => sitemapUrls(loc("https://legacy.example/")), /noncanonical sitemap host/);
  assert.throws(() => sitemapUrls(loc(origin + "/") + loc(origin + "/")), /duplicate sitemap URL/);
  for (const path of ["/boardview/index.html", "/download/file", "/404"]) {
    assert.throws(() => sitemapUrls(loc(origin + path)), /obsolete sitemap URL/);
  }
});

test("committed sitemap static paths point to indexable pages", () => {
  const sitemap = fs.readFileSync(new URL("../public/sitemap.xml", import.meta.url), "utf8");
  for (const url of sitemapUrls(sitemap)) {
    const path = url.pathname;
    if (path.startsWith("/boardview/item/")) continue;
    if (path === "/boardview/company" || path === "/bios/company") {
      assert.ok(url.searchParams.get("brand"), "company URL must name a brand");
      continue;
    }
    const asset = path.endsWith("/") ? path + "index.html" : path + ".html";
    assert.ok(fs.existsSync(new URL("../public" + asset, import.meta.url)), "obsolete sitemap URL: " + url.href);
  }
});


test("shared Worker and browser routes preserve every committed BoardView sitemap URL", () => {
  const records = mergeBoards(normalizeBoards(read("boards.json")), normalizeBoards(read("boards-large.json")));
  const sitemap = fs.readFileSync(new URL("../public/sitemap.xml", import.meta.url), "utf8");
  const paths = sitemapUrls(sitemap).map(url => url.pathname).filter(path => path.startsWith("/boardview/item/"));
  const generated = records.map(boardPath);
  assert.ok(records.length > 0);
  assert.equal(new Set(records.map(b => fileKey(b.file))).size, records.length, "file key collision");
  assert.equal(new Set(paths).size, paths.length, "duplicate sitemap entry");
  assert.deepEqual([...generated].sort(), [...paths].sort());
  assert.equal(worker.boardPath, boardPath);
  for (const record of records) {
    const card = boardCard(record);
    assert.equal(boardCardPath(card), boardPath(record));
    assert.equal(boardKey(card), fileKey(record.file));
  }
});
test("search folds diacritics, punctuation and compact model numbers consistently", () => {
  assert.equal(normalizeSearchText("إصلاحُ اللوحة-Á"), "اصلاح اللوحه a");
  assert.equal(compactSearchText("LA-1234"), compactSearchText("LA 1234"));
});
test("shared catalog keeps base precedence, rejects malformed rows and supports partial fallback", async () => {
  const base = {brand:"Dell",file:"A.zip",model:"Base"};
  const extra = {brand:"HP",file:"b.zip"};
  const fetcher = async path => Response.json(path.endsWith("boards.json") ? [{value:[base]}] : [{brand:"Dell",file:"a.zip"}, extra, {brand:"Invalid"}]);
  assert.deepEqual(await fetchBoardCatalog({fetcher}), [base,extra]);
  const partial = async path => path.endsWith("boards.json") ? Response.json([base]) : new Response(null,{status:503});
  await assert.rejects(fetchBoardCatalog({fetcher:partial}));
  assert.deepEqual(await fetchBoardCatalog({fetcher:partial,allowPartial:true}),[base]);
  const document = {getElementById: () => ({textContent:JSON.stringify(base)})};
  assert.deepEqual(getInjectedBoard(fileKey(base.file),document),base);
  assert.equal(getInjectedBoard("wrong",document),null);
});
