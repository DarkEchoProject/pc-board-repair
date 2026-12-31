import { createHash } from 'node:crypto';
import { newest, pageDay, recordDay, brandDay } from './sitemap-dates.mjs';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { normalizeBiosCatalog } from '../public/bios/catalog-data.js';
import { boardPath, mergeBoards, normalizeBoards } from '../src/board-catalog.js';
import { writeHomeSummary } from './home-summary.mjs';
import { readBuildCatalog, writeBuildOutput } from './build-io.mjs';

const scriptDir = path.dirname(fileURLToPath(import.meta.url));
const repoRoot = path.resolve(scriptDir, '..');
const publicDir = path.join(repoRoot, 'public');
const boardsJson = path.join(publicDir, 'data', 'boards.json');
const boardsLargeJson = path.join(publicDir, 'data', 'boards-large.json');
const biosJson = path.join(publicDir, 'data', 'bios.json');
const sitemapOutput = path.join(publicDir, 'sitemap.xml');
const directoryOutput = path.join(publicDir, 'boardview', 'directory.html');
const { origin: site } = JSON.parse(fs.readFileSync(new URL("./site-seo.json", import.meta.url), "utf8"));

function escapeXml(value) {
  return String(value).replace(/[&<>"']/g, (ch) => ({
    '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&apos;',
  })[ch]);
}

function escapeHtml(value) {
  return String(value).replace(/[&<>"']/g, (ch) => ({
    '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;',
  })[ch]);
}

function collectHtmlPaths(relativeDir) {
  const root = path.join(publicDir, relativeDir);
  if (!fs.existsSync(root)) return [];

  const results = [];

  function walk(dir) {
    for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
      const full = path.join(dir, entry.name);

      if (entry.isDirectory()) {
        walk(full);
      } else if (entry.isFile() && entry.name.toLowerCase().endsWith('.html')) {
        results.push('/' + path.relative(publicDir, full).split(path.sep).join('/'));
      }
    }
  }

  walk(root);
  return results;
}
const staticPaths = [
  '/',
  '/boardview/index.html',
  '/boardview/featured.html',
  '/boardview/directory.html',
  '/boardview/hp-compaq-dc5800-c453-vrm-repair.html',
  '/bios/index.html',
  '/market/index.html',
  '/bios/intel.html',
  '/community.html',
  '/about.html',
  '/contact.html',
  '/privacy.html',
  '/terms.html',
  '/disclaimer.html',
  '/copyright.html',
  '/content-sources.html',
  '/rights-report.html',
  '/diagnostics/index.html',
  '/diagnostics/no-power.html',
  '/diagnostics/no-display.html',
  '/diagnostics/restarts-shuts-down.html',
  '/diagnostics/short-circuit.html',
  '/diagnostics/post-beep-codes.html',
  '/diagnostics/vrm-cpu-ram.html',
  '/component-testing/index.html',
  ...collectHtmlPaths('diagnostics'),
  ...collectHtmlPaths('component-testing'),
  ...collectHtmlPaths('bios').filter(p => p !== '/bios/company.html'),
];

const all = mergeBoards(readBuildCatalog(boardsJson, normalizeBoards), readBuildCatalog(boardsLargeJson, normalizeBoards));
const entries = new Map();
function addEntry(route, date) {
  const url = new URL(route, site);
  if (!date || url.origin !== site || url.hash || url.pathname + url.search !== route ||
      /^\/(?:downloads?|api|admin)(?:\/|$)/i.test(url.pathname) || entries.has(route)) {
    throw Error('Duplicate, undated or invalid sitemap URL: ' + route);
  }
  entries.set(route, date);
}
const boardDates = new Map();
const boardPaths = [];
const directoryItems = [];
const homeBoards = [];

for (const board of all) {
  const brand = String(board?.brand ?? '').trim();
  const model = String(board?.model ?? '').trim();
  const boardNo = String(board?.board ?? '').trim();
  const revision = String(board?.revision ?? '').trim();
  const type = String(board?.type ?? '').trim();
  const itemPath = boardPath(board);

  if (!brand || !(model || boardNo)) throw Error('Empty BoardView page: ' + itemPath);
  boardDates.set(itemPath, recordDay(board, true));
  boardPaths.push(itemPath);

  directoryItems.push({
    brand,
    model,
    board: boardNo,
    revision,
    type,
    path: itemPath,
  });

  homeBoards.push(board);
}

const biosRecords = readBuildCatalog(biosJson, normalizeBiosCatalog);
writeHomeSummary(homeBoards, biosRecords.length);

function toPublicUrlPath(p) {
  if (p.endsWith('/index.html')) return p.slice(0, -'index.html'.length);
  if (p.endsWith('.html')) return p.slice(0, -'.html'.length);
  return p;
}
const grouped = new Map();
for (const item of directoryItems.sort((a, b) =>
  a.brand.localeCompare(b.brand, 'en', { sensitivity: 'base' }) ||
  a.model.localeCompare(b.model, 'en', { sensitivity: 'base' }) ||
  a.board.localeCompare(b.board, 'en', { sensitivity: 'base' }) ||
  a.revision.localeCompare(b.revision, 'en', { sensitivity: 'base' })
)) {
  if (!grouped.has(item.brand)) grouped.set(item.brand, []);
  grouped.get(item.brand).push(item);
}

const directory = [];
directory.push('<!doctype html>');
directory.push('<html lang="ar" dir="rtl">');
directory.push('<head>');
directory.push('<meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1">');
directory.push('<title>فهرس جميع ملفات BoardView | PC Board Repair</title>');
directory.push('<meta name="description" content="فهرس HTML ثابت لجميع ملفات BoardView في PC Board Repair، مرتب حسب الشركة مع روابط مباشرة إلى صفحات الملفات لتسهيل التصفح والزحف.">');
directory.push('<meta name="robots" content="index,follow">');
directory.push(`<link rel="canonical" href="${site}/boardview/directory">`);
directory.push('<link rel="stylesheet" href="../style.css"><link rel="stylesheet" href="../boardview-extra.css">');
directory.push('</head>');
directory.push('<body>');
directory.push('<header><a class="logo" href="/">PC Board Repair</a><nav><a href="/">الرئيسية</a><a href="/boardview/">BoardView</a><a href="/boardview/featured">ملفات مختارة</a><a href="/diagnostics/">التشخيص</a></nav></header>');
directory.push('<main class="wrap">');
directory.push('<div class="crumb"><a href="/">الرئيسية</a> ← <a href="/boardview/">BoardView</a> ← الفهرس الكامل</div>');
directory.push('<h1>فهرس جميع ملفات BoardView</h1>');
directory.push(`<p class="muted">يتضمن هذا الفهرس ${directoryItems.length} رابطًا مباشرًا وثابتًا إلى صفحات ملفات BoardView. استخدم بحث المتصفح للوصول بسرعة إلى الشركة أو الموديل أو رقم البورد أو Revision.</p>`);

for (const [brand, items] of grouped) {
  directory.push(`<section class="sectionBlock"><h2>${escapeHtml(brand)} <span class="countBadge">${items.length}</span></h2><ul>`);
  for (const item of items) {
    const parts = [];
    if (item.model) parts.push(item.model);
    if (item.board && item.board !== item.model) parts.push(item.board);
    if (item.revision) parts.push(item.revision);
    if (item.type) parts.push(item.type);
    const label = escapeHtml(parts.join(' • ') || 'BoardView');
    directory.push(`<li><a href="${escapeHtml(item.path)}">${label}</a></li>`);
  }
  directory.push('</ul></section>');
}

directory.push('</main>');
directory.push('<footer><div class="footerLinks"><a href="/boardview/">BoardView</a><a href="/boardview/featured">ملفات مختارة</a><a href="/diagnostics/">التشخيص</a><a href="/contact">اتصل بنا</a><a href="/privacy">سياسة الخصوصية</a></div><div>© 2026 PC Board Repair</div></footer>');
directory.push('</body></html>');
directory.push('');
writeBuildOutput(directoryOutput, directory.join('\n'));

function checkPage(file, route) {
  const html = fs.readFileSync(path.join(publicDir, file), 'utf8');
  const visible = html.replace(/<(script|style)\b[^>]*>[\s\S]*?<\/\1>/gi, '')
    .replace(/<[^>]+>/g, ' ').replace(/\s+/g, ' ').trim();
  if (!/<title[^>]*>[^<]+<\/title>/i.test(html) || !/<h1\b/i.test(html) || visible.length < 80 ||
      /<meta[^>]+noindex/i.test(html)) throw Error('Empty or non-indexable page: ' + file);
  if (route) {
    // Mirror the canonical host normalization in src/seo-entry.js.
    const canonical = html.match(/<link[^>]+rel=["']canonical["'][^>]+href=["']([^"']+)/i)?.[1];
    if (canonical?.replace('https://pc-board-repair.alinasser00001.workers.dev', site) !== site + route)
      throw Error('Canonical mismatch: ' + file);
  }
}

function listingDate(record) {
  const dates = [brandDay(record.brand.trim()), recordDay(record)];
  return dates.some(Boolean) ? newest(...dates) : null;
}
const latestBoard = newest(...homeBoards.map(listingDate));
for (const route of new Set(staticPaths.map(toPublicUrlPath))) {
  const file = route.slice(1) + (route.endsWith('/') ? 'index.html' : '.html');
  checkPage(file, route);
  const dynamic = ['/', '/boardview/', '/boardview/directory'].includes(route);
  addEntry(route, newest(pageDay(file), dynamic && latestBoard));
}
const staticCount = entries.size;

function addCompanies(section, records) {
  const template = section + '/company.html';
  checkPage(template);
  const groups = new Map();
  for (const record of records) {
    const brand = record.brand.trim();
    const key = brand.toLowerCase();
    if (!brand || !record.file) throw Error('Empty company record: ' + section);
    const day = section === 'boardview' ? listingDate(record) : recordDay(record);
    const group = groups.get(key) || {brand, day: pageDay(template)};
    if (day && (!group.day || day > group.day)) group.day = day;
    groups.set(key, group);
  }
  for (const {brand, day} of [...groups.values()].sort((a,b) => a.brand.localeCompare(b.brand,'en'))) {
    addEntry('/' + section + '/company?brand=' + encodeURIComponent(brand), day);
  }
  return groups.size;
}
const boardCompanies = addCompanies('boardview', homeBoards);
const biosCompanies = addCompanies('bios', biosRecords);
for (const route of boardPaths) addEntry(route, boardDates.get(route));

const links = [...directory.join('\n').matchAll(/href="(\/boardview\/item\/[^"]+)"/g)].map(m => m[1]);
if (links.length !== boardPaths.length || new Set(links).size !== links.length ||
    links.some(route => !entries.has(route))) throw Error('BoardView directory/sitemap mismatch');

const urls = [...entries.keys()];
const sitemap = [
  '<?xml version="1.0" encoding="UTF-8"?>',
  '<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">',
  ...urls.map((urlPath) => `  <url><loc>${escapeXml(site + urlPath)}</loc><lastmod>${entries.get(urlPath)}</lastmod></url>`),
  '</urlset>',
  '',
].join('\n');
if (urls.length > 50000 || Buffer.byteLength(sitemap) > 52428800) throw Error('Split the sitemap before deploying');
writeBuildOutput(sitemapOutput, sitemap);
console.log('Sitemap audit', { staticCount, boardCompanies, biosCompanies, boards: boardPaths.length,
  dates: new Set(entries.values()).size, bytes: Buffer.byteLength(sitemap),
  sha256: createHash('sha256').update(sitemap).digest('hex') });

console.log(`Static sitemap built: ${urls.length} URL(s)`);
console.log(`Static BoardView directory built: ${directoryItems.length} file link(s)`);
console.log(`Homepage summary built for ${homeBoards.length} BoardView record(s)`);
console.log(sitemapOutput);
console.log(directoryOutput);
