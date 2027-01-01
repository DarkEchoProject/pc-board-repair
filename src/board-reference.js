import { boardName, extractFacts } from "./file-content.js";
import { boardPath, fileKey } from "./board-catalog.js";

const correctedFile = "ASUS-X570-Taichi-80-MXBA80-B01-Rev1.05-BDV-.FZ.rar";
const correctedHash = "90e41df17677eb55f20e538be758ce9c5311f5239bdeb9283c5c94341e674efd";
export const x570ManufacturerEvidence = "https://www.asrock.com/mb/AMD/X570%20Taichi/";
export function boardDisplayIdentity(board) {
  if (board.file === correctedFile && String(board.sha256 || "").toLowerCase() === correctedHash) {
    return { brand: "ASRock", model: "X570 Taichi", classificationEvidence: x570ManufacturerEvidence };
  }
  return { brand: String(board.brand || "").trim(), model: String(board.model || "").trim(), classificationEvidence: "" };
}
const norm = value => String(value ?? "").normalize("NFKC").toUpperCase().replace(/[^A-Z0-9]+/g, " ").trim().replace(/\s+/g, " ");
const compact = value => norm(value).replace(/ /g, "");
const samePhrase = (text, phrase) => !!phrase && (" " + norm(text) + " ").includes(" " + phrase + " ");
const brandKey = value => norm(value).replace(/ /g, "");

// A search term is a catalog hint. It never establishes firmware compatibility.
export function boardModelSearch(board) {
  const display = boardDisplayIdentity(board);
  if (display.classificationEvidence) return "X570 Taichi";
  const tokens = String(display.model || "").toUpperCase().match(/[A-Z0-9]+(?:[-_.][A-Z0-9]+)*/g) || [];
  const brand = compact(display.brand);
  while (tokens.length && compact(tokens[0]) === brand) tokens.shift();
  const isCode = t => t.length >= 4 && /[A-Z]/.test(t) && /\d/.test(t) && !/^(REV|VER|VERSION)\d/.test(t);
  const i = tokens.findIndex(isCode);
  if (i >= 0) {
    const term = [tokens[i]];
    // Preserve meaningful words such as Taichi after a chipset code.
    if (/^[A-Z]{1,3}\d{3,}$/.test(tokens[i]) && /^[A-Z]{4,}$/.test(tokens[i+1] || "") &&
        !/^(BOARDVIEW|MOTHERBOARD|REVISION|VERSION)$/.test(tokens[i+1])) term.push(tokens[i+1]);
    return term.join(" ");
  }
  if (tokens.length >= 2 && /^[A-Z]{4,}$/.test(tokens[0]) && /^\d{3,}$/.test(tokens[1])) return tokens.slice(0,2).join(" ");
  return "";
}
export function safeBiosUrl(value) {
  const url = typeof value === "string" ? value : "";
  const prefix = "https://github.com/DarkEchoProject/pc-board-repair/releases/download/";
  if (!url.startsWith(prefix) || /[\\\s<>"]/u.test(url)) return "";
  const tail = url.slice(prefix.length);
  if (!/^[^/?#]+\/[^?#]+(?:\?[^#]*)?$/.test(tail) || /(?:^|\/)(?:\.|%2e){1,2}(?:\/|$)/i.test(tail)) return "";
  return url;
}
export function safeOriginalVideo(value) {
  try {
    const u = new URL(String(value || ""));
    if (u.protocol !== "https:" || u.username || u.password || u.port) return "";
    return ((["www.youtube.com","youtube.com"].includes(u.hostname) && u.pathname === "/watch" && u.searchParams.get("v")) ||
      (u.hostname === "youtu.be" && /^\/[A-Za-z0-9_-]+$/.test(u.pathname))) ? u.href : "";
  } catch { return ""; }
}
const hash = value => /^[a-f0-9]{64}$/i.test(String(value || "")) ? String(value).toLowerCase() : "";
const evidence = value => typeof value === "string" && value.trim().length > 0;
// These catalog images contain mismatched revisions or prominent reseller overlays.
const unsuitableImages = new Set([
  "asrock-asrock-h81m-vg4-r3-r3-01-70-mxb1j0-a03-fz.webp",
  "asrock-asrock-h81m-vg4-r3-r3-0170-mxb1j0-a03-boardviewbdv-fz.webp",
]);
export function boardDisplayTitle(board) {
  const d = boardDisplayIdentity(board);
  let model = d.model || String(board.board || "BoardView");
  const prefix = d.brand.toLowerCase();
  while (prefix && model.toLowerCase().startsWith(prefix + " ")) model = model.slice(d.brand.length).trim();
  return [d.brand, model].filter(Boolean).join(" ");
}
const identityFields = ["brand", "model", "board", "revision"];
export function confirmedBoardIdentity(board, identity) {
  return !!identity && identityFields.every(k => typeof board[k] === "string" && board[k].trim() &&
    typeof identity[k] === "string" && board[k].trim().toLowerCase() === identity[k].trim().toLowerCase());
}
export function approvedBoardExtras(board, entry, biosByHash) {
  const result = { metrics: null, verifiedBios: [], video: null };
  if (!entry || entry.publication_approved !== true || !evidence(entry.evidence) ||
      !hash(board.sha256) || hash(entry.source_sha256) !== hash(board.sha256)) return result;
  const m = entry.metrics;
  if (m && ["components","pads","nets"].every(k => Number.isSafeInteger(m[k]) && m[k] >= 0)) {
    result.metrics = { components: m.components, pads: m.pads, nets: m.nets };
  }
  for (const link of Array.isArray(entry.bios) ? entry.bios : []) {
    if (link.approved !== true || !evidence(link.evidence) || !confirmedBoardIdentity(board, link.board_identity)) continue;
    const bios = biosByHash.get(hash(link.sha256));
    if (bios && brandKey(bios.brand) === brandKey(boardDisplayIdentity(board).brand) && safeBiosUrl(bios.download_url)) {
      result.verifiedBios.push({ file: String(bios.file), url: safeBiosUrl(bios.download_url) });
    }
  }
  const video = entry.video;
  if (video?.owner_original === true && video.approved === true && evidence(video.evidence) && safeOriginalVideo(video.url)) {
    result.video = { title: String(video.title || ""), url: safeOriginalVideo(video.url) };
  }
  return result;
}

export function shortModel(display) {
  let model = display.model;
  const escaped = display.brand.replace(/[.*+?^$\{\}()|[\]\\]/g, "\\$&");
  if (escaped) model = model.replace(new RegExp("^" + escaped + "\\s+", "i"), "");
  return model.replace(/\s*\([^)]*\)\s*$/g, "").replace(/\s+-\s+.*$/, "")
    .replace(/\s+\d{2}-[A-Z0-9-]+.*$/i, "").trim() || "BoardView";
}

// Resolve collisions at build time, without loading other details in the Worker.
// An identical catalog identity is not evidence of firmware compatibility.
function describeVariants(rows, result) {
  const variants = new Map(), identities = new Map();
  const add = (map, key, row) => {
    if (!map.has(key)) map.set(key, []);
    map.get(key).push(row);
  };
  for (const row of rows) {
    const { board, display } = row;
    const heading = display.brand + " " + shortModel(display);
    add(variants, heading.trim().toLowerCase(), row);
    add(identities, JSON.stringify(identityFields.concat("platform", "type").map(k => board[k] || "")), row);
  }
  for (const group of variants.values()) {
    if (group.length < 2) continue;
    const titles = group.map(({board}) => boardDisplayTitle(board));
    const candidates = [
      (b, i) => titles[i],
      (b, i) => [titles[i], !titles[i].includes(b.board) && b.board, b.revision].filter(Boolean).join(" · "),
      (b, i) => [titles[i], b.platform, b.revision].filter(Boolean).join(" · "),
      (b, i) => [titles[i], extension(b), byteCount(b)].filter(Boolean).join(" · "),
      (b, i) => hash(b.sha256)
        ? [titles[i], extension(b), "SHA-256 " + hash(b.sha256).slice(0, 10) + "…"].join(" · ")
        : titles[i],
    ];
    const pending = new Set(group.keys());
    for (const candidate of candidates) {
      const options = group.map(({board}, i) => candidate(board, i));
      const normalized = options.map(x => x.toLowerCase());
      for (const i of pending) {
        const id = normalized[i];
        if (options[i].length > 95 || normalized.indexOf(id) !== normalized.lastIndexOf(id)) continue;
        result.get(group[i].key).variantTitle = options[i];
        pending.delete(i);
      }
    }
    for (const i of pending) {
      const { board, key } = group[i];
      // Use the real archive label when hardware fields don't distinguish records.
      result.get(key).variantTitle = board.file;
    }
  }
  for (const group of identities.values()) {
    if (group.length < 2) continue;
    for (const {board, key} of group) {
      const other = group.find(row => row.key !== key);
      if (!other) continue;
      const left = hash(board.sha256), right = hash(other.board.sha256);
      result.get(key).peer = {
        path: boardPath(other.board), file: other.board.file,
        comparison: !left || !right ? "unknown" : left === right ? "same" : "different"
      };
    }
  }
}
export function extension(board) {
  return String(board.file).match(/\.([a-z0-9]{1,8})$/i)?.[1].toUpperCase() || "";
}
export function byteCount(board) {
  return Number.isSafeInteger(board.size_bytes) && board.size_bytes > 0
    ? board.size_bytes.toLocaleString("en-US") + " bytes" : "";
}

// Company pages already link to the first eight records. Partition the remaining
// models alphabetically into small branches for a second route to every file.
// These are catalog navigation links, never a hardware compatibility claim.
function addCatalogLinks(rows, result) {
  const companies = new Map();
  for (const row of rows) {
    const key = row.board.brand.trim().toLowerCase();
    if (!companies.has(key)) companies.set(key, []);
    companies.get(key).push(row);
  }
  function distribute(parents, rest) {
    if (!rest.length) return;
    const width = Math.ceil(rest.length / parents.length);
    parents.forEach((parent, i) => {
      const segment = rest.slice(i * width, (i + 1) * width);
      if (!segment.length) return;
      const children = segment.slice(0, 4);
      result.get(parent.key).browse = children.map(({board}) => ({
        path: boardPath(board), title: boardDisplayTitle(board)
      }));
      distribute(children, segment.slice(4));
    });
  }
  for (const group of companies.values()) {
    const rest = group.slice(8).sort((a, b) =>
      a.display.model.localeCompare(b.display.model, "en", {numeric:true}) ||
      a.board.file.localeCompare(b.board.file, "en"));
    distribute(group.slice(0, 8), rest);
  }
}

// Called by the build, never by the Worker on a page request.
export function buildBoardReferences(boards, bios, { imageFiles = new Set(), approved = {} } = {}) {
  const biosByHash = new Map(), biosByBrandToken = new Map(), groups = new Map(), rows = [];
  for (const item of bios || []) {
    const sha = hash(item.sha256), url = safeBiosUrl(item.download_url);
    if (!sha || !url || !item.file) continue;
    biosByHash.set(sha, item);
    const brand = brandKey(item.brand), words = new Set(norm(item.file).split(" ").filter(Boolean));
    for (const word of words) {
      const k = brand + "|" + word;
      if (!biosByBrandToken.has(k)) biosByBrandToken.set(k, []);
      biosByBrandToken.get(k).push(item);
    }
  }
  for (const board of boards) {
    const display = boardDisplayIdentity(board), term = boardModelSearch(board), phrase = norm(term);
    const group = phrase ? brandKey(display.brand) + "|" + phrase : "";
    const row = { board, display, term, phrase, group, key: fileKey(board.file) };
    rows.push(row);
    if (group) {
      if (!groups.has(group)) groups.set(group, []);
      groups.get(group).push(row);
    }
  }
  for (const members of groups.values()) members.sort((a,b) =>
    Number(Boolean(b.board.revision)) - Number(Boolean(a.board.revision)) ||
    String(a.board.file).localeCompare(String(b.board.file), "en"));
  const searchCache = new Map(), result = new Map();
  for (const row of rows) {
    const { board, display, term, phrase, group, key } = row;
    if (result.has(key)) continue;
    if (group && !searchCache.has(group)) {
      const candidates = (biosByBrandToken.get(brandKey(display.brand) + "|" + phrase.split(" ")[0]) || [])
        .filter(b => samePhrase(b.file, phrase)).sort((a,b) => String(a.file).localeCompare(String(b.file), "en"));
      searchCache.set(group, candidates);
    }
    const extras = approvedBoardExtras(board, approved[key], biosByHash);
    const seen = new Set(extras.verifiedBios.map(b => b.url)), searchBios = [];
    for (const b of searchCache.get(group) || []) {
      const url = safeBiosUrl(b.download_url);
      if (!url || seen.has(url)) continue;
      seen.add(url); searchBios.push({ file: String(b.file), url });
      if (searchBios.length === 4) break;
    }
    const related = (groups.get(group) || []).filter(r => r.key !== key).slice(0,6)
      .map(r => ({ title: boardDisplayTitle(r.board),
        revision: String(r.board.revision || ""), path: boardPath(r.board) }));
    const image = typeof board.image === "string" && /^[^/\\]+\.(?:webp|png|jpe?g|avif)$/i.test(board.image) &&
      imageFiles.has(board.image) && !unsuitableImages.has(board.image) && phrase && samePhrase(board.image, phrase) && samePhrase(board.image, norm(display.brand)) ? board.image : "";
    result.set(key, { fileFacts: extractFacts(board), image, searchTerm: term, searchBios, related, ...extras });
  }
  describeVariants(rows, result);
  // Removing format labels can collapse two otherwise distinct archive names.
  const byName = new Map();
  for (const row of rows) {
    const {display,key,board} = row;
    const ref = result.get(key);
    const name = boardName(display,ref,ref.fileFacts)+"|"+extension(board);
    if (!byName.has(name)) byName.set(name,[]);
    byName.get(name).push(row);
  }
  for (const group of byName.values()) {
    if (group.length<2) continue;
    const sizes = group.map(row=>byteCount(row.board));
    if (sizes.every(Boolean) && new Set(sizes).size===group.length)
      group.forEach(({key},i)=>{result.get(key).sizeLabel=sizes[i];});
  }
  addCatalogLinks(rows, result);
  return result;
}
