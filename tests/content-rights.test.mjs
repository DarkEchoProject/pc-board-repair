import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { createHash } from "node:crypto";
import { runInNewContext } from "node:vm";
import { primaryPageRedirect } from "../src/domain-redirect.mjs";

const read = p => readFileSync(new URL("../" + p, import.meta.url));
test("QRCode.js retains its original bytes after the MIT notice", () => {
  const bytes = read("public/qrcode.min.js");
  const end = bytes.indexOf(Buffer.from("*/"));
  assert.ok(end > 0);
  assert.match(bytes.subarray(0, end).toString(), /Copyright \(c\) 2012 davidshimjs/);
  let start = end + 2;
  if (bytes[start] === 13) start++;
  if (bytes[start] === 10) start++;
  assert.equal(createHash("sha256").update(bytes.subarray(start)).digest("hex"), "c541ef06327885a8415bca8df6071e14189b4855336def4f36db54bde8484f36");
});
test("reader recommendations use publisher URLs", () => {
  const source = read("public/tools-integration.js").toString().replace(/\}\)\(\);\s*$/, "globalThis.readerTest = recommendedTool;})();");
  const ctx = { document: { readyState: "loading", addEventListener() {} } };
  runInNewContext(source, ctx);
  for (const [file, host] of [["x.brd","github.com"],["x.fz","pldaniels.com"],["x.bdv","github.com"],["x.other","github.com"]]) {
    const tool = ctx.readerTest({file}, "en");
    assert.equal(new URL(tool.url).hostname, host);
    assert.equal(tool.external, true);
    assert.equal(tool.altExternal, true);
    assert.equal(new URL(tool.altUrl).hostname, "github.com");
  }
});
test("rights pages are canonical and redirect from aliases", () => {
  for (const slug of ["copyright","content-sources","rights-report"]) {
    const html = read("public/" + slug + ".html").toString();
    assert.ok(html.includes('href="https://pcbrlab.com/' + slug + '"'));
    assert.equal(primaryPageRedirect(new URL("https://www.pcbrlab.com/" + slug + "?x=1"), "GET"), "https://pcbrlab.com/" + slug + "?x=1");
  }
});

test("homepage fallback uses the publisher site", () => {
  const html = read("public/index.html").toString();
  assert.ok(html.includes('href="https://pldaniels.com/flexbv6/"'));
  assert.ok(!html.includes('href="downloads/flexbv-free-5.3162-win64.zip"'));
});

test("collection channels and report instructions are linked without asserting permission", () => {
  const html = read("public/content-sources.html").toString();
  assert.ok(html.includes("https://t.me/schematicslaptop"));
  assert.ok(html.includes("https://t.me/biosarchive"));
  const sources = JSON.parse(read("scripts/rights/collection-sources.json"));
  assert.equal(sources.length, 2);
  assert.ok(sources.every(s => s.evidence === "site_owner_statement" && s.redistribution_permission === null));
  assert.ok(read("public/contact.html").toString().includes('href="/rights-report"'));
  assert.ok(read("public/rights-report.html").toString().includes('href="/contact#rights-requests"'));
});
