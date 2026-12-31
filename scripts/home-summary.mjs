import fs from "node:fs";
import { writeBuildOutput } from "./build-io.mjs";
import { latestCards, latestLimit } from "../public/home-cards.js";
import { boardCard } from "../src/board-catalog.js";

const output = new URL("../public/data/home-data.json", import.meta.url);
const homepage = new URL("../public/index.html", import.meta.url);

export function buildLatest(dataFile = output, page = homepage) {
  const data = JSON.parse(fs.readFileSync(dataFile, "utf8"));
  const cards = latestCards(data.latest);
  const html = fs.readFileSync(page, "utf8");
  const slot = /(<div id="latestFiles" class="miniFileGrid"><!-- latest:start -->)[\s\S]*?(<!-- latest:end --><\/div>)/g;
  if (html.match(slot)?.length !== 1) throw new Error("Expected one latestFiles slot");
  writeBuildOutput(page, html.replace(slot, (_, start, end) => start + "\n" + cards + "\n" + end));
}

export function writeHomeSummary(boards, biosCount) {
  const dated = boards
    .map(board => ({ board, added: Date.parse(board.added_at ?? board.addedAt ?? "") }))
    .filter(item => Number.isFinite(item.added));
  if (dated.length < latestLimit) throw new Error("Insufficient dated BoardView records");
  // Stable sort preserves catalog order for equal timestamps.
  const latest = dated.sort((a, b) => b.added - a.added)
    .slice(0, latestLimit).map(item => boardCard(item.board));
  const contents = JSON.stringify({
    stats: {
      boardCount: boards.length,
      brandCount: new Set(boards.map(board => String(board.brand ?? "").trim())).size,
      imageCount: boards.filter(board => board.image).length,
      typeCount: new Set(boards.map(board => String(board.type ?? "").trim()).filter(Boolean)).size,
      biosCount,
    },
    latest,
  });

  latestCards(latest); // Validate before replacing the published summary.
  writeBuildOutput(output, contents);
  buildLatest();
}
