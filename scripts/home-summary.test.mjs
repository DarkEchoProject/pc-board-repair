import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { buildLatest } from "./home-summary.mjs";
import { latestCards } from "../public/home-cards.js";

const html = fs.readFileSync(new URL("../public/index.html", import.meta.url), "utf8");
const { latest } = JSON.parse(fs.readFileSync(new URL("../public/data/home-data.json", import.meta.url), "utf8"));

test("static home has the same twelve models and separate downloads as the summary", () => {
  assert.equal(latest.length, 12);
  const grid = html.split("<!-- latest:start -->")[1].split("<!-- latest:end -->")[0].trim();
  assert.equal(grid, latestCards(latest));
  assert.deepEqual([...grid.matchAll(/<h3><a href="([^"]+)"/g)].map(m => m[1]), latest.map(b => b.path));
  assert.deepEqual([...grid.matchAll(/href="\/download\/([^"]+)" download/g)].map(m => m[1]), latest.map(b => b.key));
});

test("reject unsafe routes and escape untrusted text", () => {
  const withFirst = patch => [{ ...latest[0], ...patch }, ...latest.slice(1)];
  assert.throws(() => latestCards(withFirst({ path: "javascript:alert(1)" })));
  assert.throws(() => latestCards(withFirst(latest[1])));
  assert.match(latestCards(withFirst({ model: '"<a>&' })), /&quot;&lt;a&gt;&amp;/);
});

test("read failures leave HTML intact and repeated builds are stable", t => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), "pcbr-home-"));
  t.after(() => fs.rmSync(dir, { recursive: true, force: true }));
  const data = path.join(dir, "home-data.json");
  const page = path.join(dir, "index.html");
  fs.writeFileSync(page, html);
  for (const contents of [null, "{", "{}", '{"latest":[]}', JSON.stringify({ latest: latest.slice(1) })]) {
    if (contents !== null) fs.writeFileSync(data, contents);
    assert.throws(() => buildLatest(data, page));
    assert.equal(fs.readFileSync(page, "utf8"), html);
  }
  fs.writeFileSync(data, JSON.stringify({ latest: [...latest].reverse() }));
  buildLatest(data, page);
  const changed = fs.readFileSync(page, "utf8");
  assert.notEqual(changed, html);
  buildLatest(data, page);
  assert.equal(fs.readFileSync(page, "utf8"), changed);
});
