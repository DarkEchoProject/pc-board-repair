import test from "node:test";
import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
import { readFileSync } from "node:fs";

const cwd = new URL("../", import.meta.url);
const { origin, indexNowKey } = JSON.parse(readFileSync(new URL("scripts/site-seo.json", cwd), "utf8"));
const shell = (command) => execFileSync("powershell.exe", [
  "-NoProfile", "-NonInteractive", "-ExecutionPolicy", "Bypass", "-Command", command,
], { cwd, encoding: "utf8", windowsHide: true });
const windowsOnly = { skip: process.platform !== "win32" && "requires Windows PowerShell" };

test("IndexNow defaults to an offline dry run and emits the same payload as -DryRun", windowsOnly, () => {
  const blockNetwork = "function Invoke-WebRequest { throw 'Unexpected network request' }; ";
  const run = (args = "") => shell(blockNetwork + "& ./SUBMIT-INDEXNOW.ps1 " + args);
  const output = run();
  assert.equal(output, run("-DryRun"));
  const batches = output.trim().split(/\r?\n/).map(line => JSON.parse(line));
  const sitemap = readFileSync(new URL("public/sitemap.xml", cwd), "utf8");
  const expected = [...sitemap.matchAll(/<loc>([^<]+)<\/loc>/g)].map(([, loc]) => loc.replace(/&amp;/g, "&"));
  assert.deepEqual(batches.flatMap(batch => batch.urlList), expected);
  for (const batch of batches) {
    assert.equal(batch.host, new URL(origin).hostname);
    assert.equal(batch.key, indexNowKey);
    assert.equal(batch.keyLocation, origin + "/" + indexNowKey + ".txt");
    assert.ok(batch.urlList.length > 0 && batch.urlList.length <= 5000);
  }
});

test("IndexNow rejects a wrong host and noncanonical key locations before any request", windowsOnly, () => {
  const command = "function Invoke-WebRequest { throw 'Unexpected network request' }; & ./SUBMIT-INDEXNOW.ps1 -DryRun ";
  assert.throws(() => shell(command + "-HostName legacy.example"), error => /IndexNow host must match/.test(error.stderr));
  for (const location of ["https://legacy.example/key.txt", origin + "/other/key.txt", origin + "/" + indexNowKey + ".txt?x=1"]) {
    assert.throws(() => shell(command + "-KeyLocation '" + location + "'"), error => /IndexNow keyLocation must be/.test(error.stderr));
  }
});

test("PowerShell sitemap validation rejects duplicate, obsolete, and foreign URLs", windowsOnly, () => {
  const fixtures = [
    [[origin + "/", origin + "/"], /Duplicate sitemap URL/],
    [[origin + "/boardview/index.html"], /Obsolete or non-indexable sitemap URL/],
    [["https://pcbrlab.com.invalid/"], /Invalid or noncanonical sitemap URL/],
  ];
  for (const [urls, expected] of fixtures) {
    const xml = '<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">' +
      urls.map(url => "<url><loc>" + url + "</loc></url>").join("") + "</urlset>";
    assert.throws(() => shell("$ErrorActionPreference = 'Stop'; . ./scripts/site-seo.ps1; Read-CanonicalSitemap '" + xml + "'"),
      error => expected.test(error.stderr));
  }
});
