import assert from 'node:assert/strict';
import test from 'node:test';
import fs from 'node:fs';
import { boardPath, mergeBoards, normalizeBoards } from '../src/board-catalog.js';
import { renderBoardPage } from '../src/board-reference-page.js';
import { assetPath, pageCount } from '../src/catalog-pages.js';
import { isoDay, newest, recordDay } from './sitemap-dates.mjs';

const read = file => fs.readFileSync(new URL('../public/' + file, import.meta.url), 'utf8');
const xml = read('sitemap.xml');
const rows = [...xml.matchAll(/<url><loc>https:\/\/pcbrlab\.com([^<]+)<\/loc><lastmod>([^<]+)<\/lastmod><\/url>/g)];
const entries = new Map(rows.map(([,route,date]) => [route,date]));

test('unique public URLs, one valid lastmod each, no downloads', () => {
  assert.ok(entries.size);
  assert.equal(entries.size, xml.match(/<url>/g).length);
  assert.equal(entries.size, xml.match(/<lastmod>/g).length);
  for (const [route, date] of entries) {
    assert.doesNotMatch(route, /^\/(?:downloads?|api|admin)(?:\/|$)/);
    assert.equal(isoDay(date), date);
  }
  assert.throws(() => isoDay('2026-02-29'));
  assert.throws(() => newest(null, ''));
  assert.equal(newest('2026-10-01', '2026-12-01'), '2026-12-01');
});

test('every BoardView route renders a titled canonical page, also linked in the directory', () => {
  const boards = mergeBoards(...['boards','boards-large'].map(name =>
    normalizeBoards(JSON.parse(read('data/' + name + '.json').replace(/^\uFEFF/, '')))));
  const directory = new Set();
  for (let n = 1; n <= pageCount(boards.length); n++) {
    const {html} = JSON.parse(read(assetPath('boardview','',n).slice(1)));
    for (const m of html.matchAll(/href="(\/boardview\/item\/[^"]+)"/g)) {
      assert.ok(!directory.has(m[1]));
      directory.add(m[1]);
    }
  }
  assert.equal(directory.size, boards.length);
  assert.equal([...entries.keys()].filter(p => p.startsWith('/boardview/item/')).length, boards.length);
  for (const board of boards) {
    const route = boardPath(board);
    assert.ok(directory.has(route), route);
    assert.equal(entries.get(route), recordDay(board,true));
    const html = renderBoardPage(board);
    assert.match(html, /<h1><bdi>[^<]+<\/bdi>/);
    assert.ok(html.includes('rel="canonical" href="https://pcbrlab.com' + route + '"'), route);
    assert.doesNotMatch(html, /<meta[^>]+noindex/i);
  }
});

test('company pages match both published brand lists', () => {
  for (const section of ['bios','boardview']) {
    const prefix = '/' + section + '/company?brand=';
    const links = [...read(section + '/index.html').matchAll(/href="([^"]+)"/g)]
      .map(m => m[1]).filter(path => path.startsWith(prefix));
    assert.ok(links.length);
    assert.deepEqual(new Set(links), new Set([...entries.keys()].filter(path => path.startsWith(prefix))));
  }
});
