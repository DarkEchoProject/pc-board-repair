import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { spawnSync } from "node:child_process";
import { normalizeBiosCatalog } from "../public/bios/catalog-data.js";

const root = fileURLToPath(new URL("../", import.meta.url));
const sources = [
  "scripts/build-io.mjs", "scripts/build-sitemap.mjs", "scripts/build-company-index.mjs",
  "scripts/home-summary.mjs", "scripts/site-seo.json", "src/board-catalog.js",
  "scripts/board-detail-build.mjs", "src/board-details.js", "src/seo-priority.js",
  "src/board-reference.js", "scripts/board-reference-approved.json",
  "src/site-stats.js", "public/board-catalog.js", "public/bios/catalog-data.js",
  "public/boardview/index.html",
];
const builders = ["build-company-index.mjs", "build-sitemap.mjs"];

function fixture(t) {
  const directory = fs.mkdtempSync(path.join(os.tmpdir(), "pcbr-build-test-"));
  t.after(() => fs.rmSync(directory, { recursive: true, force: true }));
  const put = (file, contents) => {
    const destination = path.join(directory, file);
    fs.mkdirSync(path.dirname(destination), { recursive: true });
    fs.writeFileSync(destination, contents);
  };
  for (const file of sources) put(file, fs.readFileSync(path.join(root, file)));
  fs.mkdirSync(path.join(directory, "public/images"), { recursive: true });
  put("public/data/boards.json", JSON.stringify([{ brand: "Fixture", file: "one.fz" }]));
  put("public/data/boards-large.json", JSON.stringify([{ brand: "Fixture", file: "two.fz" }]));
  put("public/sitemap.xml", "sentinel");
  return {
    directory, put,
    run: builder => spawnSync(process.execPath, [path.join(directory, "scripts", builder)],
      { cwd: os.tmpdir(), encoding: "utf8" }),
    read: file => fs.readFileSync(path.join(directory, file), "utf8"),
  };
}

test("both builders reject absent and invalid BIOS catalogs before changing output", t => {
  const { directory, put, run, read } = fixture(t);
  for (const bios of [null, '{"bad":true}', "[]", "[{}]"]) {
    if (bios !== null) put("public/data/bios.json", bios);
    for (const builder of builders) {
      const status = run(builder);
      assert.notEqual(status.status, 0, builder);
      assert.match(status.stderr, /build catalog: .*bios\.json/);
      assert.equal(read("public/sitemap.xml"), "sentinel");
      assert.equal(fs.existsSync(path.join(directory, "public/data/home-data.json")), false);
      assert.equal(fs.existsSync(path.join(directory, ".wrangler/pcbr-company-index.js")), false);
    }
  }
});

test("repeated catalog builds from another directory leave equivalent outputs untouched", t => {
  const { directory, put, run, read } = fixture(t);
  put("public/data/bios.json", JSON.stringify([{
    brand: "Fixture", file: "sample.zip", sha256: "a".repeat(64),
    download_url: "https://github.com/DarkEchoProject/pc-board-repair/releases/download/test/sample.zip",
  }]));
  for (const builder of builders) {
    const result = run(builder);
    assert.equal(result.status, 0, result.stderr);
  }
  const outputs = [
    "public/sitemap.xml", "public/boardview/directory.html",
    "public/boardview/index.html", "public/data/home-data.json",
    "public/data/bios-companies/66697874757265.json", ".wrangler/pcbr-company-index.js",
  ];
  const recorded = outputs.map(file => {
    const full = path.join(directory, file);
    fs.utimesSync(full, 946684800, 946684800);
    return [file, read(file), fs.statSync(full).mtimeMs];
  });
  for (const builder of builders) {
    const result = run(builder);
    assert.equal(result.status, 0, result.stderr);
  }
  for (const [file, contents, mtime] of recorded) {
    assert.equal(read(file), contents, file);
    assert.equal(fs.statSync(path.join(directory, file)).mtimeMs, mtime, file);
  }
});

test("administration password has a persistent label and raw templates use the local favicon", () => {
  const admin = fs.readFileSync(path.join(root, "public/admin.html"), "utf8");
  assert.match(admin, /<label for="adminPassword">[^<]+<\/label>/);
  assert.match(admin, /id="loginStatus"[^>]+role="status"/);
  for (const file of ["404.html", "community.html", "contact.html"]) {
    const template = fs.readFileSync(path.join(root, "public", file), "utf8");
    assert.match(template, /rel="icon" href="\/favicon\.ico(?:\?[^"]+)?"/);
    assert.doesNotMatch(template, /href="\/favicon\.svg"/);
  }
});

test("committed homepage BIOS count matches the normalized catalog", () => {
  const read = file => JSON.parse(fs.readFileSync(path.join(root, file), "utf8").replace(/^\uFEFF/, ""));
  const bios = normalizeBiosCatalog(read("public/data/bios.json"));
  const summary = read("public/data/home-data.json");
  assert.equal(summary.stats.biosCount, bios.length);
});
