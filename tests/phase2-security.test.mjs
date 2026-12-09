
import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import vm from "node:vm";
import { makeStorage } from "./sqlite-helper.mjs";
import { MarketStore, forwardMarketRequest, MARKET_ROOM } from "../src/market.js";
import { primaryPageRedirect } from "../src/domain-redirect.mjs";

const read = path => fs.readFileSync(new URL("../" + path, import.meta.url), "utf8").replace(/\r\n/g, "\n");
const origin = "https://pcbrlab.com";
const legacy = "https://pc-board-repair.alinasser00001.workers.dev";
const csrf = { origin, "sec-fetch-site": "same-origin", "x-pcbr-csrf": "1" };

function loadWorker() {
  class BaseChatRoom {
    constructor(ctx) { this.ctx = ctx; }
    async fetch() { return Response.json({ ok: true }); }
  }
  const context = vm.createContext({
    URL, URLSearchParams, Request, Response, Headers, TextEncoder, TextDecoder, crypto, atob, btoa,
    BaseChatRoom, MarketStore, forwardMarketRequest, MARKET_ROOM,
    baseWorker: { fetch: async () => Response.json({ ok: true }) },
  });
  const source = read("src/app.js").replace(/^import .*;\n/gm, "")
    .replace("export class ChatRoom", "class ChatRoom").replace("export default", "const worker =");
  vm.runInContext(source + "\nglobalThis.sut = { worker, ChatRoom, createSession };", context);
  const { worker, ChatRoom, createSession } = context.sut;
  const objects = new Map();
  let unavailable = false;
  const env = {
    ADMIN_TOKEN: "fixture-admin-password",
    SESSION_SECRET: "fixture-session-signing-secret",
    GOOGLE_CLIENT_ID: "fixture-oauth-client",
    GOOGLE_CLIENT_SECRET: "fixture-oauth-secret",
    CHAT_ROOM: {
      getByName(name) {
        if (unavailable) throw Error("Fixture storage unavailable");
        if (!objects.has(name)) objects.set(name, new ChatRoom(makeStorage().ctx));
        return objects.get(name);
      },
    },
  };
  const request = (path, { host = origin, method = "GET", headers = {}, cookie, body } = {}) =>
    worker.fetch(new Request(host + path, {
      method, headers: { ...headers, ...(cookie ? { cookie } : {}),
        ...(body ? { "content-type": "application/json" } : {}) },
      ...(body ? { body: JSON.stringify(body) } : {}),
    }), env, {});
  return { env, request, createSession, interrupt: value => { unavailable = value; } };
}

async function legacyCookie(user, secret, expires) {
  const body = Buffer.from(JSON.stringify({ ...user, exp: expires })).toString("base64url");
  const encoder = new TextEncoder();
  const key = await crypto.subtle.importKey("raw", encoder.encode(secret), { name:"HMAC", hash:"SHA-256" }, false, ["sign"]);
  const mac = await crypto.subtle.sign("HMAC", key, encoder.encode(body));
  return "pcbr_session=" + body + "." + Buffer.from(mac).toString("base64url");
}

test("admin cookie is short-lived, host-bound, CSRF-protected and individually revocable", async () => {
  const { env, request } = loadWorker();
  const password = { authorization: "Bearer " + env.ADMIN_TOKEN };
  const login = { method: "POST", headers: { ...csrf, ...password } };
  const logout = { method: "POST", headers: csrf };
  assert.equal((await request("/api/admin/session/login", { method: "POST", headers: password })).status, 403);
  const response = await request("/api/admin/session/login", login);
  assert.equal(response.status, 200);
  assert.deepEqual(await response.json(), { ok: true });
  const set = response.headers.get("set-cookie");
  assert.match(set, /^__Host-pcbr_admin=[^;]+; Path=\/; Max-Age=900; HttpOnly; Secure; SameSite=Strict$/);
  assert.ok(!set.includes(env.ADMIN_TOKEN));
  const cookie = set.split(";")[0];
  assert.equal((await request("/api/admin/overview", { cookie })).status, 200);
  assert.equal((await request("/api/admin/market/overview", { cookie })).status, 200);
  assert.equal((await request("/api/admin/overview", { host: legacy, cookie })).status, 401);
  const write = { method: "POST", cookie, body: { enabled: false, text: "", tone: "info" } };
  assert.equal((await request("/api/admin/site/settings", write)).status, 403);
  assert.equal((await request("/api/admin/site/settings", {
    ...write, headers: { ...csrf, origin: "https://www.pcbrlab.com", "sec-fetch-site": "same-site" },
  })).status, 403);
  assert.equal((await request("/api/admin/site/settings", { ...write, headers: csrf })).status, 200);
  assert.equal((await request("/api/admin/site/session-state", { ...write, headers: csrf })).status, 404);
  const other = (await request("/api/admin/session/login", login)).headers.get("set-cookie").split(";")[0];
  const ended = await request("/api/admin/session/logout", { ...logout, cookie });
  assert.equal(ended.status, 200);
  assert.match(ended.headers.get("set-cookie"), /Max-Age=0; HttpOnly; Secure; SameSite=Strict/);
  assert.equal((await request("/api/admin/overview", { cookie })).status, 401);
  assert.equal((await request("/api/admin/overview", { cookie: other })).status, 200);
  assert.equal((await request("/api/admin/overview", { headers: password })).status, 200);
});

test("user logout revokes a legacy cookie and preserves another session for the same account", async () => {
  const { env, request, createSession, interrupt } = loadWorker();
  const user = { sub: "user-a", email: "a@example.invalid", name: "A" };
  const now = Math.floor(Date.now() / 1000);
  const cookie = await legacyCookie(user, env.SESSION_SECRET, now + 90);
  const other = "pcbr_session=" + await createSession(user, env);
  const third = "pcbr_session=" + await createSession(user, env);
  assert.notEqual(other, third);
  assert.equal((await request("/api/auth/me", { cookie })).status, 200);
  const logout = { method: "POST", cookie, headers: csrf };
  assert.equal((await request("/api/auth/logout", { ...logout, headers: { origin: legacy } })).status, 403);
  interrupt(true);
  const failed = await request("/api/auth/logout", logout);
  assert.equal(failed.status, 503);
  assert.equal(failed.headers.get("set-cookie"), null);
  interrupt(false);
  assert.equal((await request("/api/auth/me", { cookie })).status, 200);
  assert.equal((await request("/api/auth/logout", { ...logout, headers: { origin } })).status, 200);
  assert.equal((await request("/api/auth/me", { cookie })).status, 401);
  assert.equal((await request("/api/chat/send", { method: "POST", cookie, body: { text: "fixture" } })).status, 401);
  assert.equal((await request("/api/auth/me", { cookie: other })).status, 200);
  assert.equal((await request("/api/auth/me", { cookie: third })).status, 200);
  const expired = await legacyCookie(user, env.SESSION_SECRET, now - 1);
  assert.equal((await request("/api/auth/me", { cookie: expired })).status, 401);
});

test("legacy hosts redirect public documents and preserve private routing", async () => {
  for (const host of [legacy, "https://www.pcbrlab.com"]) {
    for (const method of ["GET", "HEAD"]) {
      for (const path of ["/", "/sitemap.xml", "/bios/models/dell-optiplex-7010", "/boardview/?page=2"]) {
        assert.equal(primaryPageRedirect(new URL(host + path), method), origin + path);
      }
      for (const path of ["/api/auth/google", "/api/auth/google/callback", "/api/admin/overview",
        "/api/market/listings", "/admin", "/admin/", "/admin.html", "/login", "/download/sample", "/downloads/a.zip"]) {
        assert.equal(primaryPageRedirect(new URL(host + path), method), null);
      }
    }
    assert.equal(primaryPageRedirect(new URL(host + "/boardview/"), "POST"), null);
  }
  assert.equal(primaryPageRedirect(new URL(origin + "/"), "GET"), null);
  const { request } = loadWorker();
  for (const host of [origin, legacy, "https://www.pcbrlab.com"]) {
    const google = await request("/api/auth/google", { host });
    assert.equal(google.status, 302);
    const consent = new URL(google.headers.get("location"));
    assert.equal(consent.origin, "https://accounts.google.com");
    assert.equal(consent.searchParams.get("redirect_uri"), host + "/api/auth/google/callback");
    assert.ok(consent.searchParams.get("state"));
    assert.equal((await request("/api/auth/me", { host })).status, 401);
    assert.equal((await request("/api/admin/overview", { host })).status, 401);
  }
});

test("stricter admin script CSP is report-only and admin scripts load in dependency order", () => {
  const source = read("src/entry.js").replace(/^import .*;\n/gm, "")
    .replace(/^export \{ ChatRoom \};\n/m, "").replace("export default", "const worker =");
  const sandbox = vm.createContext({ Response, Headers, URL });
  vm.runInContext(source + "\nglobalThis.securityHeaders = withSecurityHeaders;", sandbox);
  const html = () => new Response("<html></html>", { headers: { "content-type": "text/html" } });
  for (const path of ["/admin", "/admin/", "/admin.html"]) {
    const headers = sandbox.securityHeaders(html(), path).headers;
    assert.match(headers.get("content-security-policy"), /script-src [^;]*'unsafe-inline'/);
    assert.doesNotMatch(headers.get("content-security-policy-report-only"), /script-src [^;]*'unsafe-inline'/);
  }
  assert.equal(sandbox.securityHeaders(html(), "/market/").headers.get("content-security-policy-report-only"), null);
  const admin = read("public/admin.html");
  assert.doesNotMatch(admin, /<script\s*>/);
  assert.match(admin, /admin-session\.js[^>]* defer><\/script><script src="\/admin-dashboard\.js[^>]* defer><\/script><script src="\/admin-market\.js[^>]* defer>/);
  assert.doesNotMatch(read("public/admin-session.js"), /sessionStorage\.(?:getItem|setItem)/);
});
