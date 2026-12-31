import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import { homeRanking, injectRanking } from "../src/home-popular.js";

const url = new URL("https://pcbrlab.com/?test=1");
const { latest } = JSON.parse(fs.readFileSync(new URL("../public/data/home-data.json", import.meta.url)));
const items = latest.slice(0, 6).map((board, i) => ({ board, key: board.key, count: 6 - i }));
const healthy = () => Response.json({ items, total: 21 });

function fixture() {
  const entries = new Map();
  let now = 0;
  const cache = {
    match(key) {
      const entry = entries.get(key);
      return entry?.until > now ? entry.response.clone() : undefined;
    },
    put(key, response) {
      const ttl = Number(response.headers.get("cache-control").split("=")[1]);
      entries.set(key, { response, until: now + ttl });
    },
  };
  return {
    tick(seconds) { now += seconds; },
    async get(loader) {
      const tasks = [];
      const result = await homeRanking(url, { waitUntil: p => tasks.push(p) }, loader, cache, 30);
      await Promise.all(tasks);
      return result;
    },
  };
}

test("only the internal top URL is requested and the cache lasts 3600 seconds", async () => {
  const f = fixture();
  let calls = 0;
  const load = req => {
    calls++;
    assert.equal(req.url, "https://pcbrlab.com/api/stats/top?limit=6&include=boards");
    assert.equal(req.headers.has("cookie"), false);
    assert.equal(req.redirect, "manual");
    return healthy();
  };
  const first = await f.get(load);
  assert.equal(first.source, "fresh");
  assert.equal(first.html.match(/<article /g).length, 6);
  f.tick(3599);
  assert.equal((await f.get(load)).source, "hit");
  assert.equal(calls, 1);
  f.tick(1);
  assert.equal((await f.get(load)).source, "fresh");
  assert.equal(calls, 2);
});

for (const [name, failure] of Object.entries({
  offline: () => { throw Error("offline"); },
  timeout: () => new Promise(() => {}),
  http503: () => new Response(null, { status: 503 }),
  empty: () => Response.json({ items: [] }),
  missing: () => Response.json({ items: items.slice(1) }),
  duplicate: () => Response.json({ items: items.map(() => items[0]) }),
  malformed: () => new Response("{"),
})) {
  test(name + ": directory on cold start, last good after expiry, then recovery", async () => {
    const f = fixture();
    assert.deepEqual(await f.get(failure), { source: "directory" });
    const first = await f.get(healthy);
    f.tick(3601);
    assert.deepEqual(await f.get(failure), { ...first, source: "stale" });
    assert.equal((await f.get(healthy)).source, "fresh");
    f.tick(7 * 86400);
    assert.equal((await f.get(failure)).source, "directory");
  });
}

test("HTMLRewriter preserves the static directory link on failure", () => {
  const html = fs.readFileSync(new URL("../public/index.html", import.meta.url), "utf8");
  assert.match(html, /id="popularFiles"[^>]*><a [^>]*href="\/boardview\/directory"/);
  const attrs = {};
  injectRanking({ on(selector, handler) {
    assert.equal(selector, "#popularFiles");
    handler.element({ setAttribute(k, v) { attrs[k] = v; } });
  } }, { source: "directory" });
  assert.equal(attrs["data-ranking"], "directory");
});

test("preview outage switches never affect production or overwrite a good ranking", async () => {
  const { homepageRanking } = await import("../src/home-popular.js");
  const entries = new Map();
  const cache = { match: k => entries.get(k)?.clone(), put: (k,v) => entries.set(k,v) };
  const ctx = { waitUntil() {} };
  const env = { HOME_RANKING_SAMPLE: "preview" };
  let calls = 0;
  const router = { fetch(req, bindings) {
    calls++;
    assert.equal(!!bindings.homeSample, new URL(req.url).hostname.endsWith(".workers.dev"));
    return healthy();
  } };
  const open = u => homepageRanking(new URL(u), env, ctx, router, cache);
  const preview = "https://example.workers.dev/";
  assert.equal((await open(preview)).source, "fresh");
  assert.equal((await open(preview + "?ranking-test=offline")).source, "stale");
  assert.equal((await open(preview + "?ranking-test=cold")).source, "directory");
  assert.equal((await open(preview)).source, "hit");
  assert.equal(calls, 1);
  assert.equal((await open("https://pcbrlab.com/?ranking-test=cold")).source, "fresh");
  assert.equal(calls, 2);
});
