import { buildNavigation } from "./catalog-pages.mjs";
import fs from "node:fs";
import { fileURLToPath } from "node:url";
import { normalizeBiosCatalog, groupBiosCompanies } from "../public/bios/catalog-data.js";
import { boardPath, mergeBoards, normalizeBoards } from "../src/board-catalog.js";
import { groupBiosDownloadKeys } from "../src/site-stats.js";
import { writeHomeSummary } from "./home-summary.mjs";
import { readBuildCatalog, writeBuildOutput } from "./build-io.mjs";
import { buildBoardDetails } from "./board-detail-build.mjs";
import { buildBoardReferences } from "../src/board-reference.js";

const SAMPLE_LIMIT = 8;
const dataDir = new URL("../public/data/", import.meta.url);
const outputDir = new URL("../.wrangler/", import.meta.url);
const output = fileURLToPath(new URL("pcbr-company-index.js", outputDir));

function summarizeCompanies(records, makeExample) {
  const companies = new Map();
  for (const item of records) {
    const brand = item.brand.trim();
    const key = brand.toLowerCase();
    if (!companies.has(key)) companies.set(key, { brand, count: 0, examples: [] });
    const company = companies.get(key);
    company.count += 1;
    if (company.examples.length < SAMPLE_LIMIT) company.examples.push(makeExample(item));
  }
  return companies;
}

function escapeHtml(value) {
  return String(value ?? "").replace(/[&<>"']/g, character => ({
    "&": "&amp;",
    "<": "&lt;",
    ">": "&gt;",
    '"': "&quot;",
    "'": "&#039;",
  })[character]);
}

function writeBoardviewCompanyCards(boards) {
  const page = fileURLToPath(new URL("../public/boardview/index.html", import.meta.url));
  const contents = fs.readFileSync(page, "utf8");
  const newline = contents.match(/\r?\n/)?.[0] ?? "\n";
  const section = /<!-- boardview-companies:start -->[\s\S]*?<!-- boardview-companies:end -->/;
  if (!section.test(contents)) throw new Error("BoardView company card markers are missing.");

  const brands = [...new Set(boards.map(board => board.brand))]
    .sort((a, b) => a.localeCompare(b, "en"));
  const cards = brands.map(brand => {
    const records = boards.filter(board => board.brand === brand);
    const models = [...new Set(records.map(board => board.model).filter(Boolean))]
      .sort((a, b) => String(a).localeCompare(String(b), "en"))
      .slice(0, 3)
      .join("، ");
    const href = "/boardview/company?brand=" + encodeURIComponent(brand);
    const description = models + (records.length > 3 ? "…" : "");
    return [
      `    <a class="card" href="${escapeHtml(href)}">`,
      `      <h2>${escapeHtml(brand)}</h2>`,
      `      <p class="muted">${escapeHtml(description)}</p>`,
      `      <div class="countBadge">${records.length} ملف</div>`,
      "    </a>",
    ].join(newline);
  }).join(newline);
  const replacement = [
    "<!-- boardview-companies:start -->",
    '  <div id="companies" class="grid companyGrid">',
    cards,
    "  </div>",
    "  <!-- boardview-companies:end -->",
  ].join(newline);
  const updated = contents.replace(section, () => replacement);
  if (updated === contents) return;

  const temporary = `${page}.${process.pid}.tmp`;
  try {
    fs.writeFileSync(temporary, updated, "utf8");
    fs.renameSync(temporary, page);
  } finally {
    fs.rmSync(temporary, { force: true });
  }
}

const baseBoards = readBuildCatalog(new URL("boards.json", dataDir), normalizeBoards);
const largeBoards = readBuildCatalog(new URL("boards-large.json", dataDir), normalizeBoards);
const boards = mergeBoards(baseBoards, largeBoards);
const boardview = summarizeCompanies(boards, board => ({
  label: [board.model || board.file, board.board, board.revision].filter(Boolean).join(" • "),
  href: boardPath(board),
}));
const biosRecords = readBuildCatalog(new URL("bios.json", dataDir), normalizeBiosCatalog);
const imageFiles = new Set(fs.readdirSync(new URL("../public/images/", import.meta.url), { withFileTypes: true }).filter(e => e.isFile()).map(e => e.name));
const approved = JSON.parse(fs.readFileSync(new URL("./board-reference-approved.json", import.meta.url), "utf8"));
const references = buildBoardReferences(boards, biosRecords, { imageFiles, approved });
buildNavigation(boards, biosRecords, references);
// Build small detail assets so cold Worker requests do not parse and rank the full catalog.
for (const [bucket, records] of buildBoardDetails(boards, largeBoards, { references }).entries()) {
  const filename = bucket.toString(16).padStart(2, "0") + ".json";
  writeBuildOutput(new URL(`../public/data/board-details/${filename}`, import.meta.url), JSON.stringify(records));
}
// Derived assets only; the source catalog remains unchanged.
const shardDir = new URL("../public/data/bios-companies/", import.meta.url);
fs.mkdirSync(shardDir, { recursive: true });
const activeShards = new Set();
for (const [assetPath, records] of groupBiosCompanies(biosRecords)) {
  const filename = assetPath.split("/").at(-1);
  const destination = fileURLToPath(new URL(filename, shardDir));
  activeShards.add(filename);
  const contents = JSON.stringify(records);
  writeBuildOutput(destination, contents);
}
for (const entry of fs.readdirSync(shardDir, { withFileTypes: true })) {
  if (entry.isFile() && /^[0-9a-f]+\.json$/.test(entry.name) && !activeShards.has(entry.name)) {
    fs.rmSync(new URL(entry.name, shardDir));
  }
}
console.log(`BIOS company catalogs built: ${activeShards.size} files`);
const keyDir = new URL("../public/data/bios-download-keys/", import.meta.url);
fs.mkdirSync(keyDir,{recursive:true});
const keyGroups=groupBiosDownloadKeys(biosRecords);
for(const bucket of "0123456789abcdef"){
  const file=fileURLToPath(new URL(bucket+".json",keyDir)),content=JSON.stringify(keyGroups.get(bucket)||[]);
  writeBuildOutput(file, content);
}
console.log("BIOS statistics lookup built: 16 files");
const bios = summarizeCompanies(biosRecords, item => ({
  label: String(item.file),
  href: item.download_url,
}));

const source = `export const catalogSizes = { boardview: ${boards.length}, bios: ${biosRecords.length} };\nexport const companies = {
  boardview: new Map(${JSON.stringify([...boardview])}),
  bios: new Map(${JSON.stringify([...bios])}),
};\n`;
writeBuildOutput(output, source);
writeBoardviewCompanyCards(boards);
writeHomeSummary(boards, biosRecords.length);
console.log(`Company index built: ${boardview.size} BoardView and ${bios.size} BIOS companies`);
