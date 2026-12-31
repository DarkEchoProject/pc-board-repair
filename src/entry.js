import appWorker, { ChatRoom } from "./app.js";
import { boardPath, mergeBoards, normalizeBoards } from "./board-catalog.js";
import { priorityBoardPages, priorityCompanyPages } from "./seo-priority.js";
import { pageHref, pageNumber, assetPath } from "./catalog-pages.js";
import { companies, catalogSizes } from "../.wrangler/pcbr-company-index.js";
import { lookupBoardDetail, readBoardDetail } from "./board-details.js";

const SITE = "https://pcbrlab.com";
const RELEASE_PREFIX = "/DarkEchoProject/pc-board-repair/releases/download/";
const LEGACY_BOARDVIEW_COMPANIES = { asrock: "ASRock", dell: "Dell", hp: "HP", msi: "MSI" };
let mergedBoardsCache = null;
let largeBoardsCache = null;

const escapeHtml = (value) => String(value ?? "").replace(/[&<>"']/g, c => ({
  "&": "&amp;",
  "<": "&lt;",
  ">": "&gt;",
  '"': "&quot;",
  "'": "&#039;",
}[c]));

const norm = (value) => String(value ?? "").trim().toLowerCase();
const safeJsonForHtml = (value) => JSON.stringify(value)
  .replace(/</g, "\\u003c")
  .replace(/>/g, "\\u003e")
  .replace(/&/g, "\\u0026")
  .replace(/\u2028/g, "\\u2028")
  .replace(/\u2029/g, "\\u2029");

async function readJsonAsset(assets, path, required = false) {
  const response = await assets.fetch(new Request(`${SITE}${path}`));
  if (!response.ok) {
    if (required) throw new Error(`${path} unavailable`);
    return [];
  }
  const text = (await response.text()).replace(/^\uFEFF/, "");
  return normalizeBoards(JSON.parse(text));
}

async function getLargeBoards(env) {
  if (largeBoardsCache) return largeBoardsCache;
  largeBoardsCache = await readJsonAsset(env.ASSETS, "/data/boards-large.json");
  return largeBoardsCache;
}

async function getMergedBoards(env) {
  if (mergedBoardsCache) return mergedBoardsCache;
  const [base, large] = await Promise.all([
    readJsonAsset(env.ASSETS, "/data/boards.json", true),
    getLargeBoards(env),
  ]);

  mergedBoardsCache = mergeBoards(base, large);
  return mergedBoardsCache;
}

function boardsResponse(boards) {
  return new Response(JSON.stringify(boards), {
    headers: {
      "content-type": "application/json; charset=utf-8",
      "cache-control": "public, max-age=60",
    },
  });
}

function safeReleaseUrl(value) {
  try {
    const url = new URL(String(value || ""));
    if (url.protocol !== "https:" || url.hostname !== "github.com") return "";
    if (!url.pathname.startsWith(RELEASE_PREFIX)) return "";
    return url.toString();
  } catch {
    return "";
  }
}

function wrappedEnvironment(env) {
  const originalAssets = env.ASSETS;
  const mergedAssets = {
    async fetch(input) {
      const request = input instanceof Request ? input : new Request(input);
      const url = new URL(request.url);
      if (url.pathname === "/data/boards.json") {
        return boardsResponse(await getMergedBoards(env));
      }
      return originalAssets.fetch(request);
    },
  };
  let detailPromise;
  return {
    ...env,
    ASSETS: mergedAssets,
    lookupBoardDetail(key) {
      detailPromise ??= readBoardDetail(originalAssets, key);
      return detailPromise;
    },
  };
}

class IntegrationHead {
  element(element) {
    element.append(
      `<script>(()=>{const p=location.pathname;if(p==='/'||p==='/index.html'||p.startsWith('/boardview/item/')){const s=document.createElement('script');s.src='/tools-integration.js?v=20261119-1';s.defer=true;document.head.append(s)}})();</script>`,
      { html: true },
    );
  }
}

function withIntegrations(response) {
  if (response.status === 304) return response;
  const contentType = response.headers.get("content-type") || "";
  if (!contentType.includes("text/html")) return response;
  return new HTMLRewriter()
    .on("head", new IntegrationHead())
    .transform(response);
}

function withSecurityHeaders(response, pathname) {
  const headers = new Headers(response.headers);
  headers.set("x-content-type-options", "nosniff");
  headers.set("referrer-policy", "strict-origin-when-cross-origin");
  headers.set("x-frame-options", "SAMEORIGIN");
  headers.set("permissions-policy", "camera=(), microphone=(), geolocation=(), payment=(), usb=()");
  headers.set("strict-transport-security", "max-age=31536000");

  const contentType = headers.get("content-type") || "";
  if (contentType.includes("text/html")) {
    headers.set(
      "content-security-policy",
      "default-src 'self'; base-uri 'self'; object-src 'none'; frame-ancestors 'self'; script-src 'self' 'unsafe-inline' https://www.googletagmanager.com https://static.cloudflareinsights.com; style-src 'self' 'unsafe-inline'; img-src 'self' data: blob: https://i.ytimg.com https://*.google-analytics.com https://www.googletagmanager.com; frame-src https://www.youtube.com https://www.youtube-nocookie.com; connect-src 'self' https://*.google-analytics.com https://*.analytics.google.com https://www.googletagmanager.com https://cloudflareinsights.com; font-src 'self' data:; form-action 'self' https://accounts.google.com; upgrade-insecure-requests",
    );
    if (/^\/admin(?:\/|\.html)?$/.test(pathname)) {
      const enforced = headers.get("content-security-policy");
      headers.set("content-security-policy-report-only",
        enforced.replace("script-src 'self' 'unsafe-inline'", "script-src 'self'"));
    }
  }

  return new Response(response.status === 304 ? null : response.body, {
    status: response.status,
    statusText: response.statusText,
    headers,
  });
}

function finalize(response, pathname) {
  return withSecurityHeaders(withIntegrations(response), pathname);
}

function renderPriorityNotes({ sectionTitle, checks, links }) {
  const steps = checks.map(check => `<li>${escapeHtml(check)}</li>`).join("");
  const related = links.map(([href, label]) =>
    `<li><a href="${escapeHtml(href)}">${escapeHtml(label)}</a></li>`,
  ).join("");
  return `<section class="sectionBlock priorityNotes"><h2>${escapeHtml(sectionTitle)}</h2><ol>${steps}</ol><ul>${related}</ul></section>`;
}

function boardSeoBlock(board, similar) {
  const priority = priorityBoardPages.get(board.file);
  if (priority) return renderPriorityNotes(priority);
  const brand = escapeHtml(board.brand);
  const model = escapeHtml(board.model || "BoardView");
  const boardNo = escapeHtml(board.board || "");
  const revision = escapeHtml(board.revision || "");
  const platform = escapeHtml(board.platform || "");
  const type = escapeHtml(board.type || "BoardView");
  const file = escapeHtml(board.file || "");
  const companyUrl = `/boardview/company?brand=${encodeURIComponent(board.brand)}`;

  const facts = [
    `هذه الصفحة مخصصة لملف ${type} الخاص بلوحة ${brand}${board.model ? ` ${model}` : ""}.`,
    boardNo ? `رقم البورد المسجل للملف هو ${boardNo}.` : "",
    revision ? `الإصدار المسجل هو ${revision}.` : "",
    platform ? `المنصة المسجلة في قاعدة الملفات هي ${platform}.` : "",
    file ? `اسم الملف الأصلي هو ${file}.` : "",
  ].filter(Boolean).join(" ");

  const similarHtml = similar.length
    ? `<div><h3>ملفات BoardView مرتبطة ومقترحة</h3><div class="grid">${similar.map(item => `<a class="card" href="${boardPath(item)}"><span class="brandTag">${escapeHtml(item.brand)}</span><h3>${escapeHtml(item.model || item.board || "BoardView")}</h3><p class="muted">${escapeHtml([item.board, item.revision, item.type].filter(Boolean).join(" • ") || item.file)}</p></a>`).join("")}</div></div>`
    : "";

  return `<section class="sectionBlock pcbrBoardSeo"><h2>معلومات فنية عن ${brand} ${model}</h2><p>${facts}</p><p class="muted">استخدم بيانات الموديل ورقم البورد وRevision لمقارنة الملف مع اللوحة قبل التحميل. يمكنك أيضًا استعراض <a href="${companyUrl}">ملفات ${brand}</a> أو <a href="/boardview/directory">فهرس جميع موديلات BoardView</a> أو <a href="/boardview/featured">الملفات المختارة</a> أو العودة إلى <a href="/boardview/">دليل BoardView الكامل</a>.</p>${similarHtml}</section>`;
}

class BoardSeoAfter {
  constructor(board, similar) {
    this.board = board;
    this.similar = similar;
  }
  element(element) {
    element.after(boardSeoBlock(this.board, this.similar), { html: true });
  }
}

class BoardDataHead {
  constructor(board) {
    this.board = board;
  }
  element(element) {
    element.append(
      `<script type="application/json" id="pcbr-board-data">${safeJsonForHtml(this.board)}</script>`,
      { html: true },
    );
  }
}

async function withBoardSeo(request, response, env) {
  if (!response.ok || request.method !== "GET") return response;
  const contentType = response.headers.get("content-type") || "";
  if (!contentType.includes("text/html")) return response;

  const url = new URL(request.url);
  const match = url.pathname.match(/^\/boardview\/item\/([a-z0-9]+)(?:\/[^/]*)?\/?$/i);
  if (!match) return response;

  try {
    const detail = await lookupBoardDetail(env, match[1]);
    const board = detail?.board;
    if (!board) return response;
    return new HTMLRewriter()
      .on("head", new BoardDataHead(board))
      .on("article.boardDetail", new BoardSeoAfter(board, detail.related))
      .transform(response);
  } catch {
    return response;
  }
}

async function withCustom404(request, response, env) {
  if (response.status !== 404 || request.method !== "GET") return response;

  const url = new URL(request.url);
  if (
    url.pathname.startsWith("/api/") ||
    url.pathname.startsWith("/download/") ||
    url.pathname.startsWith("/downloads/")
  ) return response;

  const accept = request.headers.get("accept") || "";
  if (accept && !accept.includes("text/html") && !accept.includes("*/*")) return response;

  const page = await env.ASSETS.fetch(new Request(`${SITE}/404.html`));
  if (!page.ok) return response;

  const headers = new Headers(page.headers);
  headers.set("cache-control", "no-store");
  return new Response(page.body, {
    status: 404,
    statusText: "Not Found",
    headers,
  });
}

function renderCompanyPage(response, company, isBios, canonical, number, html) {
  const priority = priorityCompanyPages.get(canonical.slice(SITE.length).split("&page=")[0]);
  const name = priority?.title ?? `${company.brand} ${isBios ? "BIOS" : "BoardView"}`;
  const title = `${name} — صفحة ${number} | PC Board Repair`;
  const heading = priority?.title ?? (isBios ? `ملفات BIOS — ${company.brand}` : `${company.brand} BoardView`);
  const description = priority?.description ?? (isBios
    ? `تصفح ملفات BIOS الخاصة بشركة ${company.brand} وابحث بالموديل أو رقم اللوحة.`
    : `تصفح خرائط BoardView الخاصة بشركة ${company.brand} حسب الموديل ورقم اللوحة والإصدار.`);
  const count = company.count.toLocaleString("ar-LB");
  const text = value => ({ element(element) { element.setInnerContent(value); } });

  return new HTMLRewriter()
    .on("title", text(title))
    .on('meta[name="description"]', {
      element(element) { element.setAttribute("content", description); },
    })
    .on("head", {
      element(element) {
        element.append(`<link rel="canonical" href="${escapeHtml(canonical)}">`, { html: true });
      },
    })
    .on("body", {
      element(element) {
        element.setAttribute("data-company-editorial", "");
      },
    })
    .on(isBios ? "#biosCompanyHeading" : "#title", text(heading + " — صفحة " + number))
    .on(isBios ? "#biosCompanyDescription" : "#intro", {
      element(element) {
        element.setInnerContent(description);
        if (priority && number === 1) element.after(renderPriorityNotes(priority), { html: true });
      },
    })
    .on(isBios ? "#biosCrumbBrand" : "#crumbBrand", text(company.brand))
    .on(isBios ? "#biosCompanyTotal" : "#totalStat", text(count))
    .on(isBios ? "#biosResultCount" : "#resultCount", text(`عدد ملفات الشركة ${count}`))
    .on("#catalogPage", { element(el) { el.setInnerContent(html, { html: true }); } })
    .transform(response);
}

async function listingHtml(env, section, brand, page) {
  const path = assetPath(section, brand, page);
  const response = await env.ASSETS.fetch(new Request(SITE + path));
  if (!response.ok) throw Error("Missing listing");
  const data = await response.json();
  if (!data.html || data.route !== pageHref(section,brand,page)) throw Error("Invalid listing");
  return data.html;
}

function pageRedirect(url, size) {
  const page = pageNumber(url,size);
  if (!page) return new Response(null, {status:404});
  if (page === 1 && url.searchParams.has("page")) {
    url.searchParams.delete("page");
    return Response.redirect(url,301);
  }
}

async function directoryResponse(request,env,ctx,section) {
  const url = new URL(request.url);
  const size = catalogSizes[section];
  const invalid = pageRedirect(url,size);
  if (invalid) return invalid;
  const page = pageNumber(url,size);
  const base = pageHref(section,"",1);
  const template = await appWorker.fetch(new Request(url.origin + base, {method:request.method}),env,ctx);
  if (!template.ok) return template;
  const bios = section === "bios";
  const heading = (bios ? "أرشيف BIOS" : "فهرس جميع ملفات BoardView") + " — صفحة " + page;
  const headers = new Headers(template.headers);
  for (const key of ["etag","last-modified","content-length"]) headers.delete(key);
  headers.set("cache-control","public, max-age=300");
  const response = new Response(template.body,{headers});
  if (request.method === "HEAD") return response;
  const html = await listingHtml(env,section,"",page);
  return new HTMLRewriter()
    .on("title",{element(el){el.setInnerContent(heading+" | PC Board Repair");}})
    .on("h1",{element(el){el.setInnerContent(heading);}})
    .on('link[rel="canonical"]',{element(el){el.setAttribute("href",SITE+pageHref(section,"",page));}})
    .on("#catalogPage",{element(el){el.setInnerContent(html,{html:true});}})
    .transform(response);
}

async function companyPageResponse(request, env, ctx) {
  if (request.method !== "GET" && request.method !== "HEAD") return null;
  const url = new URL(request.url);
  if (url.pathname === "/boardview/directory" || url.pathname === "/bios/") {
    try {
      return await directoryResponse(request,env,ctx,url.pathname === "/bios/" ? "bios" : "boardview");
    } catch {
      return new Response(null,{status:503,headers:{"cache-control":"no-store"}});
    }
  }
  const legacy = url.pathname.match(/^\/boardview\/(asrock|dell|hp|msi)(?:\.html)?\/?$/i);
  if (legacy) {
    url.pathname = "/boardview/company";
    url.searchParams.set("brand", LEGACY_BOARDVIEW_COMPANIES[legacy[1].toLowerCase()]);
    return Response.redirect(url, 301);
  }

  const match = url.pathname.match(/^\/(boardview|bios)\/company(?:\.html)?\/?$/);
  if (!match) return null;

  const requestedBrand = url.searchParams.get("brand");
  const section = match[1];
  const company = companies[section].get(norm(requestedBrand));
  const headOnly = request.method === "HEAD";
  if (!company) {
    return new Response(headOnly ? null : "Not Found", {
      status: 404,
      headers: { "cache-control": "no-store" },
    });
  }

  const invalid = pageRedirect(url, company.count);
  if (invalid) return invalid;
  const page = pageNumber(url,company.count);
  const companyPath = `/${section}/company`;
  if (url.pathname !== companyPath || requestedBrand !== company.brand || url.searchParams.getAll("brand").length !== 1) {
    url.pathname = companyPath;
    url.searchParams.set("brand", company.brand);
    return Response.redirect(url, 301);
  }

  try {
    const templateRequest = new Request(new URL(companyPath, url), { method: request.method });
    const template = await appWorker.fetch(templateRequest, env, ctx);
    if (!template.ok) throw new Error("Company page template unavailable");

    // Asset validators belong to the shared template, while each company has its own HTML.
    const headers = new Headers(template.headers);
    headers.delete("etag");
    headers.delete("last-modified");
    headers.delete("content-length");
    const response = new Response(headOnly ? null : template.body, { headers });
    const canonical = SITE + pageHref(section, company.brand, page);
    return headOnly ? response : renderCompanyPage(response, company, section === "bios", canonical, page, await listingHtml(env,section,company.brand,page));
  } catch {
    return new Response(headOnly ? null : "Temporary error", {
      status: 503,
      headers: { "cache-control": "no-store" },
    });
  }
}

export { ChatRoom };

export default {
  async fetch(request, env, ctx) {
    const url = new URL(request.url);

    const companyResponse = await companyPageResponse(request, env, ctx);
    if (companyResponse) {
      const response = await withCustom404(request, companyResponse, env);
      return finalize(response);
    }

    const wrappedEnv = wrappedEnvironment(env);
    let response = await appWorker.fetch(request, wrappedEnv, ctx);
    response = await withCustom404(request, response, env);
    response = await withBoardSeo(request, response, wrappedEnv);

    const match = url.pathname.match(/^\/download\/([a-z0-9]+)\/?$/i);
    if (!match || response.status < 300 || response.status >= 400) return finalize(response, url.pathname);

    const location = response.headers.get("location") || "";
    let locationPath = "";
    try { locationPath = new URL(location, SITE).pathname; } catch {}
    if (!locationPath.startsWith("/downloads/")) return finalize(response);

    const board = (await lookupBoardDetail(wrappedEnv, match[1]))?.external;
    if (!board) return finalize(response);

    const target = safeReleaseUrl(board.download_url);
    if (!target) return finalize(new Response("Invalid download target", { status: 500 }));
    return finalize(Response.redirect(target, 302));
  },
};
