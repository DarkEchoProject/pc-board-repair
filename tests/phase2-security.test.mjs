
import { safeNext, queryNext, loginHref, isLoginPage } from "../public/login-return.js";
import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import os from "node:os";
import { backup } from "node:sqlite";
import { SiteStats } from "../src/site-stats.js";
import { backupPage } from "../src/backup.js";
import vm from "node:vm";
import { makeStorage } from "./sqlite-helper.mjs";
import { MarketStore, forwardMarketRequest, MARKET_ROOM, MARKET_TERMS_VERSION } from "../src/market.js";
import { primaryPageRedirect } from "../src/domain-redirect.mjs";

const read = path => fs.readFileSync(new URL("../" + path, import.meta.url), "utf8").replace(/\r\n/g, "\n");
const origin = "https://pcbrlab.com";
const legacy = "https://pc-board-repair.alinasser00001.workers.dev";
const csrf = { origin, "sec-fetch-site": "same-origin", "x-pcbr-csrf": "1" };

function loadWorker(stores = new Map(), sourceText = read("src/app.js"), fetchGoogle) {
  class BaseChatRoom {
    constructor(ctx) { this.ctx = ctx; }
    async fetch() { return Response.json({ ok: true }); }
  }
  const context = vm.createContext({
    URL, URLSearchParams, Request, Response, Headers, TextEncoder, TextDecoder, crypto, atob, btoa,
    safeNext, queryNext, BaseChatRoom, MarketStore, forwardMarketRequest, MARKET_ROOM, backupPage,
    fetch: fetchGoogle,
    baseWorker: { fetch: async () => Response.json({ ok: true }) },
  });
  const source = sourceText.replace(/^import .*;\n/gm, "")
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
        if (!stores.has(name)) stores.set(name, makeStorage());
        if (!objects.has(name)) objects.set(name, new ChatRoom(stores.get(name).ctx));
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
  return { env, request, createSession, stores, interrupt: value => { unavailable = value; } };
}

test("Google sign-in issues a session only after affirmative email verification", async () => {
  const callback = "/api/auth/google/callback?code=fixture-code&state=fixture-state";
  for (const emailVerified of [true, false, undefined, null, "true"]) {
    const profile = { sub: "fixture-user", email: "user@example.test", email_verified: emailVerified };
    const { request } = loadWorker(new Map(), undefined, async url => {
      if (url === "https://oauth2.googleapis.com/token") {
        return Response.json({ access_token: "fixture-access-token" });
      }
      assert.equal(url, "https://openidconnect.googleapis.com/v1/userinfo");
      return Response.json(profile);
    });
    const response = await request(callback, { cookie: "pcbr_oauth_state=fixture-state" });
    if (emailVerified === true) {
      assert.equal(response.status, 302);
      assert.equal(response.headers.get("location"), origin + "/");
      assert.ok(response.headers.getSetCookie().some(cookie => cookie.startsWith("pcbr_session=")));
    } else {
      assert.equal(response.status, 403);
      assert.deepEqual(response.headers.getSetCookie(), []);
    }
  }
});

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

test("session store outage is retryable and leaves the authenticated cookie intact", async () => {
  const { env, request, createSession, interrupt } = loadWorker();
  const user = { sub:"outage-user", email:"outage@example.invalid", name:"Outage fixture" };
  const cookie = "pcbr_session=" + await createSession(user, env);
  interrupt(true);
  for (const [target, method] of [
    ["/api/auth/me", "GET"], ["/api/market/listings", "GET"], ["/api/chat/send", "POST"],
  ]) {
    const r = await request(target, { cookie, method });
    assert.equal(r.status, 503);
    assert.equal(r.headers.get("set-cookie"), null);
    assert.equal((await r.json()).code, "session_store_unavailable");
  }
  assert.equal((await request("/api/auth/me")).status, 401);
  interrupt(false);
  assert.equal((await request("/api/auth/me", {cookie})).status, 200);
  assert.equal((await request("/api/auth/logout", { method:"POST", headers:csrf, cookie })).status, 200);
  assert.equal((await request("/api/auth/me", {cookie})).status, 401);
});

test("download gate preserves 503 and does not serve assets or redirect to login", async () => {
  const app = vm.createContext({ URL, Request, Response, Headers, primaryPageRedirect,
    baseWorker: { fetch: async request => {
      assert.equal(new URL(request.url).pathname, "/api/auth/me");
      return Response.json({ code:"session_store_unavailable" }, { status:503, headers:{"cache-control":"no-store"} });
    } },
  });
  const source = read("src/header-entry.js").replace(/^import .*;\n/gm, "")
    .replace(/^export \{ ChatRoom \};\n/m, "").replace("export default", "const worker =");
  vm.runInContext(source + "\nglobalThis.worker = worker;", app);
  for (const method of ["GET","HEAD"]) {
    const r = await app.worker.fetch(new Request(origin + "/download/fixture", {method}), {}, {});
    assert.equal(r.status, 503);
    assert.equal(r.headers.get("location"), null);
    assert.equal(r.headers.get("cache-control"), "no-store");
    if (method === "HEAD") assert.equal(await r.text(), "");
  }
  assert.match(read("public/auth-ui.js"), /if\(authUnavailable\)\{\s*alert/);
});

test("synthetic OAuth callback keeps code and state out of app output and the Preview profile requests redaction", async () => {
  const { request } = loadWorker();
  const markers = ["synthetic-oauth-code-only", "synthetic-oauth-state-only"];
  const response = await request("/api/auth/google/callback?code=" + markers[0] + "&state=" + markers[1]);
  assert.equal(response.status, 400);
  assert.equal(response.headers.get("cache-control"), "no-store");
  const output = (await response.text()) + JSON.stringify([...response.headers]);
  for (const marker of markers) assert.ok(!output.includes(marker));
  const config = read("wrangler.toml");
  const preview = config.split("[previews.observability]\n")[1]?.split(/\n\[/)[0];
  assert.match(preview || "", /^redact_query_string = true$/m);
});

test("isolated restore reloads data stores and carries newer revocations forward before reopening", async t => {
  const root = fs.mkdtempSync(path.join(os.tmpdir(),"pcbr-recovery-fixture-"));
  const before = loadWorker();
  const restoredStores = new Map();
  const files = [];
  t.after(() => {
    for (const store of [...before.stores.values(), ...restoredStores.values()]) store.db.close();
    for (const file of files) fs.rmSync(file, { force:true });
    fs.rmdirSync(root);
  });
  const { env, request, createSession } = before;
  const user = { sub:"recovery-user", email:"recovery@example.invalid", name:"Recovery fixture" };
  const revoked = "pcbr_session=" + await createSession(user,env);
  const healthy = "pcbr_session=" + await createSession(user,env);
  const bearer = { authorization:"Bearer " + env.ADMIN_TOKEN };
  const adminLogin = await request("/api/admin/session/login",{method:"POST",headers:{...csrf,...bearer}});
  assert.equal(adminLogin.status,200);
  const revokedAdmin = adminLogin.headers.get("set-cookie").split(";")[0];
  assert.equal((await request("/api/auth/me",{cookie:revoked})).status,200);
  assert.equal((await request("/api/admin/site/settings", {
    method:"POST", headers:bearer, body:{enabled:true,text:"Recovery fixture",tone:"info"},
  })).status,200);
  assert.equal((await request("/api/admin/market/overview",{headers:bearer})).status,200);
  const consent = await request("/api/market/consent", { method:"POST", body:{accepted:true,version:MARKET_TERMS_VERSION} });
  assert.equal(consent.status,200);
  const marketCookie = healthy + "; " + consent.headers.get("set-cookie").split(";")[0];
  const listing = await request("/api/market/listings", {method:"POST",cookie:marketCookie,body:{
    requestId:crypto.randomUUID(),kind:"wanted",category:"ic",title:"Fixture recovery listing",
    description:"Synthetic data for the isolated recovery exercise.",country:"لبنان",city:"طرابلس",
    contactKind:"telegram",contact:"fixture_recovery",price:"",photos:[],
  }});
  assert.equal(listing.status,201);
  const { listing: saved } = await listing.json();
  const photo = new Uint8Array([0,1,127,255]);
  before.stores.get(MARKET_ROOM).ctx.storage.sql.exec("INSERT INTO market_photos VALUES(?,?,?,?,?)",
    "fixture-photo",saved.id,"image/png",photo.buffer,0);
  before.stores.set("repair-main",makeStorage());
  await before.stores.get("repair-main").ctx.storage.put("messages",[{id:"fixture-message"}]);
  before.stores.set("site-stats",makeStorage());
  const stats = new SiteStats(before.stores.get("site-stats").ctx.storage);
  await before.stores.get("site-stats").ctx.storage.put("visitCount",7);
  assert.equal(stats.record("visits","","a".repeat(64)).ok,true);
  const statsBefore=await stats.summary();

  const start = performance.now();
  for (const [name, state] of before.stores) {
    const file = path.join(root,name + ".sqlite");
    files.push(file);
    await backup(state.db,file);
    restoredStores.set(name,makeStorage(file,structuredClone(state.kv)));
  }

  // Security state is captured separately after the operational snapshot.
  assert.equal((await request("/api/auth/logout",{method:"POST",headers:csrf,cookie:revoked})).status,200);
  assert.equal((await request("/api/admin/session/logout",{method:"POST",headers:csrf,cookie:revokedAdmin})).status,200);
  const liveSecurity = before.stores.get("site-admin").db.prepare("SELECT key,expires FROM revoked_sessions").all();
  assert.equal(liveSecurity.length,2);
  const restored = loadWorker(restoredStores);
  restored.env.PCBR_SESSION_RECOVERY_HOLD="1";
  assert.equal((await restored.request("/api/auth/me",{cookie:revoked})).status,503);
  assert.equal((await restored.request("/api/admin/overview",{cookie:revokedAdmin})).status,503);
  assert.equal((await restored.request("/api/auth/google")).status,503);
  const db = restoredStores.get("site-admin").db;
  assert.equal(db.prepare("SELECT name FROM site_accounts WHERE id=?").get(user.sub).name,user.name);
  assert.equal(db.prepare("SELECT COUNT(*) AS n FROM revoked_sessions").get().n,0);
  restoredStores.get("site-admin").ctx.storage.transactionSync(()=>{
    const keep = db.prepare("INSERT INTO revoked_sessions(key,expires) VALUES(?,?) ON CONFLICT(key) DO UPDATE SET expires=MAX(expires,excluded.expires)");
    for (const record of liveSecurity) keep.run(record.key,record.expires);
  });
  delete restored.env.PCBR_SESSION_RECOVERY_HOLD;
  assert.equal((await restored.request("/api/auth/me",{cookie:revoked})).status,401);
  assert.equal((await restored.request("/api/auth/me",{cookie:healthy})).status,200);
  assert.equal((await restored.request("/api/admin/overview",{cookie:revokedAdmin})).status,401);
  assert.equal((await restored.request("/api/admin/site/backup?table=revoked_sessions",{headers:bearer})).status,400);
  assert.equal((await (await restored.request("/api/site/notice")).json()).text,"Recovery fixture");
  const listingAfter = await restored.request("/api/market/listings/" + saved.id,{cookie:marketCookie});
  assert.equal(listingAfter.status,200);
  assert.equal((await listingAfter.json()).listing.title,"Fixture recovery listing");
  const image = await (await restored.request("/api/admin/market/backup?table=photos",{headers:bearer})).json();
  assert.deepEqual(Buffer.from(image.items[0].data_base64,"base64"),Buffer.from(photo));
  assert.deepEqual(await restoredStores.get("repair-main").ctx.storage.get("messages"),[{id:"fixture-message"}]);
  assert.deepEqual(await new SiteStats(restoredStores.get("site-stats").ctx.storage).summary(),statsBefore);
  t.diagnostic("Isolated local recovery, four SQLite stores plus fixture KV and verification: "+Math.round(performance.now()-start)+" ms");
});

test("SEO-A: ten cycles preserve the final target and never link the login header to itself", () => {
  const source = read("public/auth-ui.js");
  const render = source.slice(source.indexOf("function renderHeader()"), source.indexOf("\n  }", source.indexOf("function renderHeader()")) + 4);
  assert.match(read("public/login.html"), /noindex,\s*nofollow/i);
  const target = "/market/?listing=12&compose=1#reply";
  let old = target;
  for (let i = 0; i < 10; i++) {
    old = "/login?next=" + encodeURIComponent(old);
    const result = new URL(loginHref(old), origin);
    assert.equal(result.searchParams.get("next"), target);
    assert.equal(queryNext(new URL(old, origin).searchParams), target);
    for (const pathname of ["/login", "/login/", "/login.html", "/LOGIN", "/%6Cogin", "/login/index.html"]) {
      const document = {
        querySelector: () => ({ querySelector: () => null }),
        createElement: tag => { assert.notEqual(tag, "a"); return {}; },
      };
      vm.runInNewContext(render + "\nrenderHeader()", {
        standardizeHeaderNav() {}, document, location: { pathname }, isLoginPage,
        currentUser: null, authUnavailable: false,
      });
    }
  }
});

test("SEO-A: normalize before selection, reject unsafe and ambiguous return paths", () => {
  for (const value of ["//outside.invalid", "https://outside.invalid", "/\\outside.invalid",
    "/%2foutside.invalid", "/%255coutside.invalid", "/a/..//outside.invalid", "/api/auth/google",
    "/%61pi/auth/google", "/login.html?next=%2F%2Foutside.invalid", "/login?next=/a&next=/b",
    "/%0a/", "/%zz", "/login", "/login/", "/" + "a".repeat(1000)]) {
    assert.equal(safeNext(value), "/", value);
  }
  assert.equal(queryNext(new URLSearchParams("next=/a&next=/b")), "/");
  assert.equal(safeNext("/market/?next=/login&compose=1"), "/market/?compose=1");
  assert.equal(safeNext("%2Fbios%2F%3Fq%3DA%252BB"), "/bios/?q=A%2BB");
  for (const value of ["/downloads/a%20b.zip?key=a%2Bb", "/boardview/?q=A%26B#top",
    "/admin/", "/community", "/market/?listing=1", "/bios/?q=%D8%A8"]) {
    assert.equal(safeNext(value), value);
    assert.equal(safeNext("/login.html?next=" + encodeURIComponent(value)), value);
  }
});

test("SEO-A: real session lifecycle with synthetic Google responses and legacy cookies", async () => {
  const { request } = loadWorker(new Map(), undefined, async url => {
    if (url === "https://oauth2.googleapis.com/token") return Response.json({access_token:"fixture"});
    assert.equal(url, "https://openidconnect.googleapis.com/v1/userinfo");
    return Response.json({sub:"fixture", email:"fixture@example.test", email_verified:true});
  });
  for (const target of ["/market/?compose=1#reply", "/download/fixture?q=a%2Bb", "/admin/", "/community"]) {
    const old = "/login?next=" + encodeURIComponent(target);
    const start = await request("/api/auth/google?next=" + encodeURIComponent(old));
    assert.equal(start.status, 302);
    const state = new URL(start.headers.get("location")).searchParams.get("state");
    const cookies = start.headers.getSetCookie().map(c => c.split(";")[0]);
    assert.ok(cookies.includes("pcbr_oauth_next=" + encodeURIComponent(target)));
    const callback = "/api/auth/google/callback?code=fixture&state=" + state;
    const response = await request(callback, {cookie:cookies.join("; ")});
    assert.equal(response.headers.get("location"), origin + target);
    const cookie = response.headers.getSetCookie().find(c => c.startsWith("pcbr_session=")).split(";")[0];
    assert.equal((await request("/api/auth/me", {cookie})).status, 200);
    assert.equal((await request("/api/auth/logout", {method:"POST",headers:csrf,cookie})).status, 200);
    assert.equal((await request("/api/auth/me", {cookie})).status, 401);
  }
  for (const [value, expected] of [["/login?next=%2Fbios%2F", "/bios/"], ["//outside.invalid", "/"]]) {
    const cookie = "pcbr_oauth_state=test; pcbr_oauth_next=" + encodeURIComponent(value);
    const end = await request("/api/auth/google/callback?code=fixture&state=test", {cookie});
    assert.equal(end.headers.get("location"), origin + expected);
  }
});

test("SEO-A: protected download redirects guests once without losing the file query", async () => {
  const app = vm.createContext({ URL, Request, Response, Headers, primaryPageRedirect, loginHref,
    baseWorker: {fetch: async () => new Response(null, {status:401})} });
  const source = read("src/header-entry.js").replace(/^import .*;\n/gm, "")
    .replace(/^export \{ ChatRoom \};\n/m, "").replace("export default", "const worker =");
  vm.runInContext(source + "\nglobalThis.worker = worker;", app);
  const path = "/download/fixture?file=a%2Bb&v=1";
  const response = await app.worker.fetch(new Request(origin + path), {}, {});
  assert.equal(response.status, 302);
  assert.equal(response.headers.get("location"), origin + loginHref(path));
});
