import test from "node:test";
import assert from "node:assert/strict";
import { buildBoardDetails, similarBoards } from "../scripts/board-detail-build.mjs";
import { boardDetailBucket, readBoardDetail } from "../src/board-details.js";
import { fileKey, mergeBoards } from "../src/board-catalog.js";
import { primaryPageRedirect } from "../src/domain-redirect.mjs";

test("derived board detail lookup preserves catalog priority, suggestions and release destination", async () => {
  const base = [{ brand: "Dell", file: "a.fz", model: "Model", board: "A", revision: "1" }];
  const large = [
    { ...base[0], download_url: "https://github.com/example/release/a.fz" },
    { brand: "Dell", file: "b.fz", model: "Model", board: "A", revision: "2" },
    { brand: "Other", file: "c.fz", model: "Another" },
  ];
  const boards = mergeBoards(base, large);
  const buckets = buildBoardDetails(boards, large);
  const requests = [];
  const assets = { async fetch(request) {
    const path = new URL(request.url).pathname;
    requests.push(path);
    const bucket = parseInt(path.split("/").at(-1), 16);
    return Response.json(buckets[bucket]);
  } };
  for (const board of boards) {
    const key = fileKey(board.file);
    const detail = await readBoardDetail(assets, key.toUpperCase());
    assert.deepEqual(detail.board, board);
    assert.deepEqual(detail.related, similarBoards(board, boards));
    assert.equal(detail.external?.download_url ?? null, large.find(item => fileKey(item.file) === key)?.download_url ?? null);
    assert.equal(requests.at(-1), `/data/board-details/${boardDetailBucket(key).toString(16).padStart(2, "0")}.json`);
  }
  assert.equal(await readBoardDetail(assets, "missing"), null);
  await assert.rejects(readBoardDetail({ fetch: async () => new Response(null, {status: 404}) }, "abc"), /unavailable/);
});

test("HTTP redirects preserve the path and query and keep private alias requests on their host", () => {
  assert.equal(primaryPageRedirect(new URL("http://pcbrlab.com/boardview/item/a?x=1"), "GET"), "https://pcbrlab.com/boardview/item/a?x=1");
  assert.equal(primaryPageRedirect(new URL("http://www.pcbrlab.com/bios/?brand=Dell"), "GET"), "https://pcbrlab.com/bios/?brand=Dell");
  assert.equal(primaryPageRedirect(new URL("http://www.pcbrlab.com/api/auth/logout"), "POST"), "https://www.pcbrlab.com/api/auth/logout");
  assert.equal(primaryPageRedirect(new URL("http://pcbrlab.com/download/a?next=1"), "HEAD"), "https://pcbrlab.com/download/a?next=1");
  assert.equal(primaryPageRedirect(new URL("https://pcbrlab.com/"), "GET"), null);
  assert.equal(primaryPageRedirect(new URL("http://unrelated.example/"), "GET"), null);
});
