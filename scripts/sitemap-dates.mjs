import fs from 'node:fs';
import { execFileSync } from 'node:child_process';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { fileKey } from '../src/board-catalog.js';

// A checkout's mtimes are NOT document dates. The baseline records each HTML
// source's Git date and the last change to each individual catalog record,
// comparing 9 boards.json and 8 boards-large.json revisions through base.
const history = JSON.parse(fs.readFileSync(new URL('./sitemap-history.json', import.meta.url)));
const changes = new Map();
for (const [day, keys] of Object.entries(history.boardChanges)) {
  for (const key of keys.split(' ')) {
    if (changes.has(key)) throw Error('Duplicate history key: ' + key);
    changes.set(key, day);
  }
}

export function isoDay(value) {
  const s = String(value);
  const day = s.slice(0, 10);
  if (!/^\d{4}-\d{2}-\d{2}(T.*)?$/.test(s) || !Number.isFinite(Date.parse(s)) ||
      new Date(day).toISOString().slice(0, 10) !== day) throw Error('Invalid lastmod: ' + s);
  return new Date(s).toISOString().slice(0, 10);
}

export function newest(...values) {
  const dates = values.filter(Boolean).map(isoDay);
  if (!dates.length) throw Error('Missing verified sitemap date');
  return dates.sort().at(-1);
}

// Company and directory listings change when visible fields or membership
// change. A checksum-only revision belongs to the detail page.
export function brandDay(brand) {
  return history.boardBrands[brand.toLowerCase()];
}

export function recordDay(record, board = false) {
  const dates = [record.updated_at, record.updatedAt, record.modified_at, record.added_at, record.addedAt];
  if (board) dates.push(changes.get(fileKey(record.file)));
  return dates.some(Boolean) ? newest(...dates) : null;
}

// In full clones, also pick up HTML changes after the baseline. A shallow
// boundary commit must never be treated as a change to every source file.
const pages = new Map(Object.entries(history.pages));
const root = fileURLToPath(new URL('../', import.meta.url));
const git = (...args) => execFileSync('git', args, {cwd: root, encoding:'utf8', stdio:['ignore','pipe','ignore']}).trim();
try {
  if (git('rev-parse','--is-shallow-repository') === 'false' &&
      path.resolve(git('rev-parse','--show-toplevel')) === path.resolve(root)) {
    const log = git('log','--format=@%cI','--name-only',history.base + '..HEAD','--','public/**/*.html','public/*.html');
    let day;
    for (const line of log.split('\n')) {
      if (line.startsWith('@')) day = isoDay(line.slice(1));
      else if (line && day) pages.set(line, newest(pages.get(line), day));
    }
  }
} catch {
  console.warn('No complete Git history available. Using verified sitemap dates.');
}

export function pageDay(file) {
  return pages.get('public/' + file);
}
