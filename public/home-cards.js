import { boardKey, boardCardPath as detailHref } from "./board-catalog.js?v=20261119-1";

export const latestLimit = 12;
const entities = { "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#039;" };
const esc = value => String(value ?? "").replace(/[&<>"']/g, c => entities[c]);

export function miniCard(b, count = 0) {
  const key = boardKey(b);
  const href = detailHref(b);
  if (!/^[a-z0-9]+$/.test(key) || !/^\/boardview\/item\/[a-z0-9]+\/[a-z0-9-]+$/.test(href)
      || !href.startsWith('/boardview/item/' + key + '/')) {
    throw new Error("Invalid BoardView card route");
  }
  const meta = [b.board, b.revision, b.type].filter(Boolean).join(" • ");
  const badge = count ? `<span class="popularCount">${esc(count.toLocaleString("ar"))} تحميل</span>` : "";
  return `<article class="miniFile">
  <div class="miniFileTop"><span class="brandTag">${esc(b.brand)}</span>${badge}</div>
  <h3><a href="${esc(href)}">${esc(b.model || b.board || "BoardView")}</a></h3>
  <p class="muted">${esc(meta || "ملف صيانة")}</p>
  <div class="miniFileActions"><a class="imageBtn" href="${esc(href)}">التفاصيل</a><a class="btn downloadTrack" data-brand="${esc(b.brand)}" data-model="${esc(b.model)}" href="/download/${esc(key)}" download>تحميل</a></div>
</article>`;
}

export function latestCards(latest) {
  if (!Array.isArray(latest) || latest.length < latestLimit) {
    throw new Error("home-data.json needs 12 latest boards");
  }
  const cards = latest.slice(0, latestLimit);
  if (cards.some(b => !b?.key || !(b.model || b.board)) ||
      new Set(cards.map(boardKey)).size !== latestLimit) {
    throw new Error("Incomplete or duplicate latest board");
  }
  return cards.map(b => miniCard(b)).join("\n");
}

export function popularCards(data) {
  const items = data?.items;
  if (!Array.isArray(items) || items.length !== 6 ||
      new Set(items.map(item => item.key)).size !== 6 ||
      items.some(({ key, count, board }, i) =>
        !key || key !== board?.key || !(board.model || board.board) ||
        !Number.isSafeInteger(count) || count < 1 || (i && count > items[i - 1].count))) {
    throw new Error("Invalid download ranking");
  }
  return items.map(({ board, count }) => miniCard(board, count)).join("\n");
}
