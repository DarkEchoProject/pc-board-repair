import { fileKey } from "../src/board-catalog.js";
import { boardDetailBucket } from "../src/board-details.js";
import { priorityBoardPages } from "../src/seo-priority.js";

const norm = value => String(value ?? "").trim().toLowerCase();
export function similarBoards(board, boards) {
  const identity = norm(board.file);
  const brand = norm(board.brand);
  const model = norm(board.model);
  const boardNo = norm(board.board);
  const revision = norm(board.revision);
  const platform = norm(board.platform);
  const type = norm(board.type);
  const hasManufacturer = Boolean(brand) && brand !== "other" && brand !== "unknown";
  const ranked = [];

  // The merged catalog contains each file once. Start with the closest hardware match.
  for (const item of boards) {
    if (norm(item.file) === identity) continue;
    const sameBoard = Boolean(boardNo) && norm(item.board) === boardNo;
    const sameModel = Boolean(model) && norm(item.model) === model;
    const sameBrand = hasManufacturer && norm(item.brand) === brand;
    const samePlatform = Boolean(platform) && norm(item.platform) === platform;
    if (!sameBoard && !sameModel && !sameBrand && !samePlatform) continue;

    const sameRevision = (sameBoard || sameModel) && Boolean(revision) && norm(item.revision) === revision;
    const sameType = Boolean(type) && norm(item.type) === type;
    const score = 80 * sameBoard + 40 * sameModel + 12 * sameRevision + 6 * sameBrand + 3 * samePlatform + Number(sameType);
    ranked.push({ item, score });
  }

  ranked.sort((a, b) => b.score - a.score ||
    String(a.item.model || a.item.board || a.item.file).localeCompare(String(b.item.model || b.item.board || b.item.file), "en") ||
    a.item.file.localeCompare(b.item.file, "en"));
  return ranked.slice(0, 6).map(({ item }) => item);
}

export function buildBoardDetails(boards, large, { references } = {}) {
  const buckets = Array.from({ length: 256 }, () => Object.create(null));
  const largeByKey = new Map();
  for (const board of large) {
    const key = fileKey(board.file);
    if (!largeByKey.has(key)) largeByKey.set(key, board);
  }
  for (const board of boards) {
    const key = fileKey(board.file);
    const bucket = buckets[boardDetailBucket(key)];
    if (Object.hasOwn(bucket, key)) continue;
    const external = largeByKey.get(key);
    const related = priorityBoardPages.has(board.file) ? [] : similarBoards(board, boards);
    const reference = references?.get(key);
    bucket[key] = { board, related, external: external ? { download_url: external.download_url ?? null } : null, ...(reference ? { reference } : {}) };
  }
  return buckets;
}