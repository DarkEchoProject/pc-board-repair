import { DurableObject } from "cloudflare:workers";
import { boardCard, boardPath, fileKey, normalizeBoards } from "./board-catalog.js";
import { renderBoardPage } from "./board-reference-page.js";
import { SiteStats, statsIdentity, verifiedBiosKey } from "./site-stats.js";
import { backupPage } from "./backup.js";
import { lookupBoardDetail, readBoardDetail } from "./board-details.js";

const GA_ID = "G-G13T8YNG71";
const SITE = "https://pcbrlab.com";
let boardsCache = null;

async function recordStats(request,env,kind,key="") {
  const identity=await statsIdentity(request,env);
  if(!identity)return json({ok:false},503);
  return env.CHAT_ROOM.getByName("site-stats").fetch(new Request(new URL("/api/stats/record",request.url),{method:"POST",headers:{"content-type":"application/json"},body:JSON.stringify({kind,key,identity})}));
}
function sameOriginStats(request,url){const origin=request.headers.get("origin");return (!origin||origin===url.origin)&&request.headers.get("sec-fetch-site")!=="cross-site";}

const json = (data, status = 200) => new Response(JSON.stringify(data), {
  status,
  headers: {
    "content-type": "application/json; charset=utf-8",
    "cache-control": "no-store",
  },
});

const cleanText = (value, max) => String(value ?? "")
  .replace(/[\u0000-\u001f\u007f]/g, " ")
  .replace(/\s+/g, " ")
  .trim()
  .slice(0, max);

const cleanChatMessage = (value) => String(value ?? "")
  .replace(/\r\n?/g, "\n")
  .replace(/[\u0000-\u0009\u000b-\u001f\u007f]/g, " ")
  .replace(/[^\S\n]+/g, " ")
  .replace(/ *\n */g, "\n")
  .replace(/\n{3,}/g, "\n\n")
  .trim()
  .slice(0, 500);

const downloadPath = (board) => `/download/${fileKey(board.file)}`;

async function getBoards(env) {
  if (boardsCache) return boardsCache;
  const response = await env.ASSETS.fetch(new Request(`${SITE}/data/boards.json`));
  if (!response.ok) throw new Error("boards.json unavailable");
  const text = (await response.text()).replace(/^\uFEFF/, "");
  boardsCache = normalizeBoards(JSON.parse(text));
  return boardsCache;
}

async function includeTopBoards(response, env) {
  try {
    const data = await response.clone().json();
    const keys = new Set(data.items.map(item => item.key.toLowerCase()));
    if (!keys.size) return response;

    const cards = new Map();
    // The home ranking only needs six small detail shards, not the full catalog.
    if (keys.size === 6) {
      await Promise.all([...keys].map(async key => {
        const record = await readBoardDetail(env.ASSETS, key);
        if (record?.board && fileKey(record.board.file) === key) {
          cards.set(key, boardCard(record.board));
        }
      }));
    } else {
      for (const board of await getBoards(env)) {
        const key = fileKey(board.file);
        if (keys.delete(key)) cards.set(key, boardCard(board));
        if (!keys.size) break;
      }
    }

    return json({
      ...data,
      items: data.items.map(item => ({ ...item, board: cards.get(item.key.toLowerCase()) })),
    });
  } catch {
    return response;
  }
}

const allowedCategories = new Set([
  "طلب مخطط",
  "مناقشة عطل",
  "BoardView",
  "BIOS",
  "عام",
]);

async function hashValue(value) {
  const bytes = new TextEncoder().encode(value);
  const digest = await crypto.subtle.digest("SHA-256", bytes);
  return [...new Uint8Array(digest)].map(b => b.toString(16).padStart(2, "0")).join("");
}

class AnalyticsHead {
  element(element) {
    element.prepend(
      `<script async src="https://www.googletagmanager.com/gtag/js?id=${GA_ID}"></script><script>window.dataLayer=window.dataLayer||[];function gtag(){dataLayer.push(arguments);}gtag('js',new Date());gtag('config','${GA_ID}');try{const k='pcbr-visit-last',n=Date.now(),p=Number(localStorage.getItem(k)||0);if(n-p>1800000){fetch('/api/stats/visit',{method:'POST',keepalive:true}).catch(()=>{});}localStorage.setItem(k,String(n));}catch(e){}</script>`,
      { html: true },
    );
  }
}

function withAnalytics(response) {
  if (response.status === 304) return response;
  const contentType = response.headers.get("content-type") || "";
  if (!contentType.includes("text/html")) return response;
  return new HTMLRewriter().on("head", new AnalyticsHead()).transform(response);
}

export class ChatRoom extends DurableObject {
  constructor(ctx, env) {
    super(ctx, env);
    this.rate = new Map();
  }

  async fetch(request) {
    const url = new URL(request.url);

    if (request.method === "GET" && url.pathname === "/api/chat/messages") {
      const messages = (await this.ctx.storage.get("messages")) || [];
      return json({ messages });
    }

    if (request.method === "POST" && url.pathname === "/api/chat/send") {
      let body;
      try {
        body = await request.json();
      } catch {
        return json({ error: "طلب غير صالح." }, 400);
      }

      const name = cleanText(body.name, 32);
      const text = cleanChatMessage(body.text);
      const category = allowedCategories.has(body.category) ? body.category : "عام";
      const website = cleanText(body.website, 100);
      const replyTo = cleanText(body.replyTo, 80);

      if (website) return json({ ok: true });
      if (name.length < 2) return json({ error: "اكتب اسمًا أو لقبًا من حرفين على الأقل." }, 400);
      if (text.length < 2) return json({ error: "الرسالة قصيرة جدًا." }, 400);

      const ip = request.headers.get("CF-Connecting-IP") || "unknown";
      const key = await hashValue(ip);
      const now = Date.now();
      const last = this.rate.get(key) || 0;
      if (now - last < 4000) {
        return json({ error: "انتظر بضع ثوانٍ قبل إرسال رسالة أخرى." }, 429);
      }
      this.rate.set(key, now);
      if (this.rate.size > 500) {
        const cutoff = now - 60 * 60 * 1000;
        for (const [k, t] of this.rate) if (t < cutoff) this.rate.delete(k);
      }

      const messages = (await this.ctx.storage.get("messages")) || [];
      const validReply = replyTo && messages.some(item => item.id === replyTo) ? replyTo : "";
      const message = {
        id: crypto.randomUUID(),
        name,
        category,
        text,
        time: new Date(now).toISOString(),
        ...(validReply ? { replyTo: validReply } : {}),
      };
      messages.push(message);
      const trimmed = messages.slice(-200);
      await this.ctx.storage.put("messages", trimmed);
      return json({ ok: true, message }, 201);
    }

    if (request.method === "POST" && url.pathname === "/api/chat/report") {
      let body;
      try {
        body = await request.json();
      } catch {
        return json({ error: "طلب غير صالح." }, 400);
      }
      const id = cleanText(body.id, 80);
      const messages = (await this.ctx.storage.get("messages")) || [];
      if (!messages.some(item => item.id === id)) return json({ error: "الرسالة غير موجودة." }, 404);
      const ip = request.headers.get("CF-Connecting-IP") || "unknown";
      const reporter = await hashValue(`${ip}:${id}`);
      const dedupeKey = `reported:${reporter}`;
      if (await this.ctx.storage.get(dedupeKey)) return json({ ok: true, duplicate: true });
      const reports = (await this.ctx.storage.get("reportCounts")) || {};
      reports[id] = (Number(reports[id]) || 0) + 1;
      await this.ctx.storage.put("reportCounts", reports);
      await this.ctx.storage.put(dedupeKey, true, { expirationTtl: 30 * 24 * 60 * 60 });
      return json({ ok: true });
    }

    if(url.pathname.startsWith("/api/stats/")){
      this.siteStats ||= new SiteStats(this.ctx.storage);
      if(request.method==="GET"&&url.pathname==="/api/stats/top"){
        const limit=Math.min(20,Math.max(1,Number(url.searchParams.get("limit"))||6));
        return json(await this.siteStats.top(limit));
      }
      if(request.method==="GET"&&url.pathname==="/api/stats/summary")return json(await this.siteStats.summary());
      if(request.method==="GET"&&url.pathname==="/api/stats/periods")return json(this.siteStats.periods());
      if(request.method==="GET"&&url.pathname==="/api/stats/backup"){
        const data=backupPage(this.ctx.storage.sql,"stats",url);return data?json(data):json({error:"طلب تصدير غير صالح."},400);
      }
      if(request.method==="GET"&&url.pathname==="/api/stats/backup-legacy")return json({visitCount:Number(await this.ctx.storage.get("visitCount"))||0,downloadCounts:(await this.ctx.storage.get("downloadCounts"))||{}});
      if(request.method==="POST"&&url.pathname==="/api/stats/record"){
        let body;try{body=await request.json();}catch{return json({ok:false},400);}
        const result=this.siteStats.record(body?.kind,body?.key||"",body?.identity||"");
        return json(result,result.ok?200:400);
      }
    }

    return json({ error: "Not found" }, 404);
  }
}

export default {
  async fetch(request, env, ctx) {
    const url = new URL(request.url);

    if (url.pathname.startsWith("/api/chat/")) {
      const room = env.CHAT_ROOM.getByName("repair-main");
      return room.fetch(request);
    }

    if(url.pathname.startsWith("/api/stats/")){
      if(request.method==="POST"&&url.pathname==="/api/stats/visit"){
        if(!sameOriginStats(request,url))return json({ok:false},403);
        try{return await recordStats(request,env,"visits");}catch{return json({ok:false},503);}
      }
      if(request.method==="POST"&&url.pathname==="/api/stats/bios-request"){
        if(!sameOriginStats(request,url))return json({ok:false},403);
        const link=url.searchParams.get("url")||"";
        if(!link||link.length>2000)return json({ok:false},400);
        try{const key=await verifiedBiosKey(env.ASSETS,url.origin,link);if(!key)return json({ok:false},404);return await recordStats(request,env,"bios",key);}catch{return json({ok:false},503);}
      }
      if(request.method!=="GET"||!["/api/stats/top","/api/stats/summary"].includes(url.pathname))return json({error:"Not found"},404);
      // Only the homepage preview dispatch supplies homeSample. Use the same
      // board lookup as production without changing any stored counters.
      if (env.homeSample && url.pathname === "/api/stats/top") {
        const sample = typeof env.homeSample === "string" ? JSON.parse(env.homeSample) : env.homeSample;
        return includeTopBoards(json({ ...sample, sample: true }), env);
      }
      const response=await env.CHAT_ROOM.getByName("site-stats").fetch(request);
      if(response.ok&&url.pathname==="/api/stats/top"&&url.searchParams.get("include")==="boards")return includeTopBoards(response,env);
      return response;
    }

    const downloadMatch = url.pathname.match(/^\/download\/([a-z0-9]+)\/?$/i);
    if (downloadMatch) {
      if (request.method !== "GET" && request.method !== "HEAD") {
        return new Response("Method Not Allowed", {
          status: 405,
          headers: { allow: "GET, HEAD" },
        });
      }
      try {
        const board = (await lookupBoardDetail(env, downloadMatch[1]))?.board;
        if (!board) return new Response("File not found", { status: 404 });
        if(request.method==="GET"){
          const task=recordStats(request,env,"boards",downloadMatch[1].toLowerCase()).catch(()=>{});
          if(ctx?.waitUntil)ctx.waitUntil(task);else await task;
        }
        return Response.redirect(`${url.origin}/downloads/${encodeURIComponent(board.file)}`, 302);
      } catch {
        return new Response("Temporary error", { status: 503 });
      }
    }

    const match = url.pathname.match(/^\/boardview\/item\/([a-z0-9]+)(?:\/[^/]*)?\/?$/i);
    if (match) {
      try {
        const detail = await lookupBoardDetail(env, match[1]);
        const board = detail?.board;
        if (!board) {
          return new Response("Not Found", { status: 404 });
        }
        const canonicalPath = boardPath(board);
        if (url.pathname !== canonicalPath) {
          return Response.redirect(`${SITE}${canonicalPath}`, 301);
        }
        return withAnalytics(new Response(renderBoardPage(board, detail.reference, detail.related), {
          headers: {
            "content-type": "text/html; charset=utf-8",
            "cache-control": "public, max-age=300",
          },
        }));
      } catch {
        return new Response("Temporary error", { status: 503 });
      }
    }

    const response = await env.ASSETS.fetch(request);
    return withAnalytics(response);
  },
};
