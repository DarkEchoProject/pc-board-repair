import { enrichBiosGuide } from "../src/file-content.js";
import fs from "node:fs";
import { boardPath, fileKey } from "../src/board-catalog.js";
import { boardDisplayIdentity } from "../src/board-reference.js";
import { pageHref, pageCount, pager, assetPath, esc } from "../src/catalog-pages.js";
import { writeBuildOutput } from "./build-io.mjs";

const publicRoot = new URL("../public/", import.meta.url);
const compare = new Intl.Collator("en", { numeric:true, sensitivity:"base" }).compare;
const label = b => [b.model || b.file, b.board && b.board !== b.model ? b.board : "", b.revision].filter(Boolean).join(" • ");
const byBrand = records => {
  const groups = new Map();
  for (const item of records) {
    const brand = item.brand.trim().toLowerCase();
    if (!groups.has(brand)) groups.set(brand, []);
    groups.get(brand).push(item);
  }
  return groups;
};

// Evenly distribute records so 101 files become 51 + 50, not 100 + 1.
export function* chunks(rows) {
  const pages = pageCount(rows.length);
  for (let p=1; p<=pages; p++) {
    const from = Math.ceil((p-1)*rows.length/pages);
    const to = Math.ceil(p*rows.length/pages);
    yield { p, pages, from, to, items:rows.slice(from,to) };
  }
}

function boardCard(b, compact) {
  const href = boardPath(b);
  if (compact) return `<li><a href="${href}"><bdi>${esc(b.brand)} · ${esc(label(b))}</bdi></a></li>`;
  const photo = b.image ? `<img class="boardImage" loading="lazy" src="/images/${encodeURIComponent(b.image)}" alt="${esc(b.model)}">` : "🧩";
  return `<article class="boardCard"><a class="boardImageLink" href="${href}">${photo}</a><div class="boardInfo"><h2><a class="boardTitleLink" href="${href}"><bdi>${esc(b.model || b.file)}</bdi></a></h2><p class="fileMeta">${esc([b.type,b.board,b.revision,b.platform].filter(Boolean).join(" • "))}</p><div class="boardActions"><a class="btn" href="${href}">تفاصيل الملف</a><a class="imageBtn downloadTrack" data-brand="${esc(b.brand)}" data-model="${esc(b.model)}" href="/download/${fileKey(b.file)}" download>تحميل مباشر</a></div></div></article>`;
}

function biosCard(b) {
  const hash = b.sha256.toLowerCase();
  return `<article class="biosFile" id="bios-${hash}"><div class="biosFileTop"><a class="brandTag" href="${esc(pageHref("bios",b.brand,1))}">${esc(b.brand)}</a></div><h3><bdi>${esc(b.file)}</bdi></h3><details class="biosFileHash muted"><summary>SHA-256</summary><code dir="ltr">${hash}</code></details><a class="biosDownload" href="${esc(b.download_url)}" target="_blank" rel="noopener noreferrer">تحميل BIOS</a></article>`;
}

export function buildPages(section, rows, brand = "", targets = new Map()) {
  const bios = section === "bios";
  const compact = !bios && !brand;
  const seen = new Set();
  let first;
  for (const { p, pages, from, to, items } of chunks(rows)) {
    const nav = pager(section,brand,p,pages);
    const route = pageHref(section,brand,p);
    const cards = items.map(b => {
      const key = bios ? b.sha256.toLowerCase() : boardPath(b);
      if (seen.has(key)) throw Error("Duplicate listing " + key);
      seen.add(key);
      if (bios && brand) targets.set(key, route + "#bios-" + key);
      return bios ? biosCard(b) : boardCard(b,compact);
    }).join("\n");
    const list = compact ? '<ul class="catalogIndex">'+cards+'</ul>' :
      '<div class="'+(bios ? "biosResults" : "catalogBoards")+'">'+cards+'</div>';
    const html = `<p class="muted">الملفات <bdi>${from+1}–${to}</bdi> من ${rows.length} · صفحة ${p} من ${pages}</p>${nav}${list}${nav}`;
    if (p === 1) first = html;
    writeBuildOutput(new URL("." + assetPath(section,brand,p), publicRoot), JSON.stringify({route,html}));
  }
  if (seen.size !== rows.length) throw Error("Incomplete catalog " + section);
  return {first,seen};
}

// Prefer model codes. When a maker has very few listings, accept explicit
// manufacturer or board-family names in records filed under another brand.
const mentions = b => {
  const text = [b.brand,b.model,b.board,b.file].join(" ").toUpperCase();
  const tags = new Set();
  for (const v of ["HUAQIN","TONGFANG","QUANTA","NVIDIA","PANASONIC","FUJITSU","INVENTEC","FOXCONN","HUAWEI","BIOSTAR","MICROSOFT","INTEL","GEFORCE","H61M","ODM","HSW"]) {
    if (new RegExp("\\b"+v+"\\b").test(text)) tags.add(v);
  }
  if (/\bGEFORCE\b/.test(text)) tags.add("NVIDIA");
  return tags;
};
function navigationTokens(board) {
  const tags = family(label(board));
  const name = label(board).toUpperCase();
  for (const part of name.match(/[A-Z]+[0-9]+|[A-Z]{3,}/g) || []) {
    if (!["BOARDVIEW","BRD","CAD","BDV","REV","BIOS","PDF","VIEW","MAIN","BOARD","SCH","SCHEMATIC"].includes(part)) tags.add(part);
  }
  return tags;
}
const family = value => new Set(String(value).toUpperCase().match(/[A-Z0-9]*\d[A-Z0-9]*/g)?.filter(t=>t.length>=4 && !/^\d{4}$/.test(t)) || []);
function pickBios(rows, targets, name, exclude) {
  const tokens = family(name);
  const score = b => [...family(b.file)].filter(x => tokens.has(x)).length;
  return rows.filter(b => !exclude.has(b.sha256.toLowerCase()))
    .map(b=>({b,score:score(b)})).sort((a,b)=>b.score-a.score).slice(0,6)
    .map(({b})=>({path:targets.get(b.sha256.toLowerCase()),title:"BIOS · "+b.file}));
}

function enrichModels(groups, targets, boards) {
  const root = new URL("bios/models/",publicRoot);
  const pages = fs.readdirSync(root).filter(n=>n.endsWith(".html")).map(n=>new URL(n,root));
  pages.push(new URL("bios/intel.html",publicRoot));
  for (const path of pages) {
    let html = fs.readFileSync(path,"utf8");
    const intel = path.pathname.endsWith("/intel.html");
    const name = intel ? "Intel DH55PJ — TC0048P" : html.match(/id="model-title"[^>]*>.*?<bdi>(.*?)<\/bdi>/)?.[1];
    if (!name) throw Error("Missing BIOS model heading " + path);
    const brand = name.split(" ")[0], key = brand.toLowerCase();
    const company = pageHref("bios",brand,1);
    const canonical = html.match(/rel="canonical" href="([^"]+)/)[1].replace("https://pc-board-repair.alinasser00001.workers.dev","https://pcbrlab.com");
    const trail = {"@type":"BreadcrumbList",itemListElement:[["الرئيسية","/"],[brand,company],[name,new URL(canonical).pathname]].map(([name,route],i)=>({"@type":"ListItem",position:i+1,name,item:"https://pcbrlab.com"+route}))};
    const schema = /<script type="application\/ld\+json">([\s\S]*?)<\/script>/;
    const doc = html.match(schema);
    const data = doc ? JSON.parse(doc[1]) : {"@context":"https://schema.org","@type":"WebPage",url:canonical,name};
    data.name = "تحميل BIOS "+name;
    data.breadcrumb = trail;
    const script = '<script type="application/ld+json">'+JSON.stringify(data).replace(/</g,"\\u003c")+'</script>';
    html = doc ? html.replace(schema,()=>script) : html.replace("</head>",()=>script+"</head>");
    html = html.replace(/<div class="crumb">.*?<\/div>/,()=>`<div class="crumb"><a href="/">الرئيسية</a> ← <a href="${esc(company)}">${esc(brand)}</a> ← <a aria-current="page" href="${esc(new URL(canonical).pathname)}"><bdi>${esc(name)}</bdi></a></div>`);
    html = html.replace(/<!-- related:start -->[\s\S]*?<!-- related:end -->/g,"");
    const excluded = new Set([...html.matchAll(/[a-f0-9]{64}/gi)].map(m=>m[0].toLowerCase()));
    const related = pickBios((groups.get(key)||[]).filter(b=>!intel || !/TC0048P/i.test(b.file)),targets,name,excluded);
    for (const board of boards.get(key)||[]) {
      if (related.length>=6) break;
      if (!html.includes(boardPath(board))) related.push({path:boardPath(board),title:"BoardView · "+label(board)});
    }
    const links = related.map(b=>`<li><a href="${esc(b.path)}"><bdi>${esc(b.title)}</bdi></a></li>`).join("");
    if (related.length<4) throw Error("Insufficient related BIOS links for " + name);
    html = html.replace("</main>",()=>`<!-- related:start --><section class="sectionBlock" id="related-files"><h2>ملفات أخرى من ${esc(brand)}</h2><ul>${links}</ul><p class="muted">طابق الموديل ورقم اللوحة والمراجعة قبل اختيار أي ملف.</p></section><!-- related:end --></main>`);
    writeBuildOutput(path,enrichBiosGuide(html,name,intel));
  }
}

export function buildNavigation(boards,bios,references) {
  const targets = new Map();
  const byBios = byBrand(bios);
  const byBoard = byBrand(boards);
  const order = (a,b) => compare(a.brand,b.brand) || compare(a.model,b.model) || compare(a.file,b.file);
  for (const group of byBios.values()) buildPages("bios",group.sort(order),group[0].brand,targets);
  for (const group of byBoard.values()) buildPages("boardview",group.sort(order),group[0].brand);
  buildPages("bios",bios.slice().sort(order));
  enrichModels(byBios,targets,byBoard);
  const boardsByFile = new Map(boards.map(b=>[b.file,b]));
  const grouped = byBrand(boards.map(b=>({...b,...boardDisplayIdentity(b)})));
  const extra = boards.map(b=>({path:boardPath(b),title:label(b),tags:mentions(b)}));
  const biosExtra = bios.map(b=>({path:targets.get(b.sha256.toLowerCase()),title:"BIOS · "+b.file,tags:mentions(b)}));
  const sparse = [];
  for (const group of grouped.values()) {
    group.sort(order);
    const pool = group.map(b=>({path:boardPath(boardsByFile.get(b.file)),title:label(b),tokens:navigationTokens(b),type:b.type}));
    for (const [i,b] of group.entries()) {
      const ref = references.get(fileKey(b.file));
      const tokens = pool[i].tokens;
      const ranked = pool.map((row,j)=>({row,j,score:[...tokens].reduce((sum,t)=>sum+(row.tokens.has(t)?(/\d/.test(t)?5:2):0),0) + Number(row.type===b.type)}))
        .filter(x=>x.j!==i)
        .sort((a,b)=>b.score-a.score || Math.abs(a.j-i)-Math.abs(b.j-i));
      const related = ranked.slice(0,6).map(({row})=>({path:row.path,title:row.title}));
      if (related.length<6) related.push(...pickBios(byBios.get(b.brand.toLowerCase())||[],targets,label(b),new Set()).slice(0,6-related.length));
      if (related.length<4) {
        const tags = mentions(b);
        const seen = new Set([pool[i].path,...related.map(r=>r.path)]);
        // Some catalogues list a platform code in the filename instead of a brand.
        const codes = [...tokens].filter(t=>t.length>=5 && /[A-Z]/.test(t));
        if (codes.length) {
          for (const row of [...extra,...biosExtra]) {
            if (seen.has(row.path) || !codes.some(code=>family(row.title).has(code))) continue;
            related.push({path:row.path,title:row.title});
            seen.add(row.path);
            if (related.length === 6) break;
          }
        }
        for (const row of [...extra,...biosExtra]) {
          if (related.length>=6) break;
          if (seen.has(row.path) || ![...tags].some(t=>row.tags.has(t))) continue;
          related.push({path:row.path,title:row.title});
          seen.add(row.path);
          if (related.length === 6) break;
        }
      }
      if (related.length<4) sparse.push([b.brand,related.length]);
      if (related.length>6 || new Set(related.map(r=>r.path)).size!==related.length ||
          related.some(r=>!r.path || r.path===pool[i].path)) throw Error("Invalid related links: "+b.file);
      ref.fileLinks = related;
      if (b.brand === "Other") ref.unclassifiedLinks = true;
    }
  }
  if (targets.size !== bios.length) throw Error("BIOS listing count mismatch");
  console.log("Navigation built", { bios:targets.size, boards:boards.length, sparse });
}
