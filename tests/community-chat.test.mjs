import assert from 'node:assert/strict';
import fs from 'node:fs';
import test from 'node:test';
import vm from 'node:vm';

const source = fs.readFileSync(new URL('../public/community-chat.js', import.meta.url), 'utf8');
const fixture = (id, text = id) => ({ id, text, name: 'Test user', category: 'BIOS', time: '2026-12-10T10:00:00Z' });

function createTabs(count, script = source) {
  let now = 0;
  let nextTimer = 0;
  let feed = [fixture('initial')];
  const timers = new Map();
  const tabs = [];

  for (let i = 0; i < count; i++) {
    const elements = new Map();
    const listeners = new Map();
    const requests = [];
    let renders = 0;
    let failed = false;
    let deferred = null;
    function element(id) {
      const children = [];
      return {
        id, children, scrollTop: 0, scrollHeight: 1000, clientHeight: 400, value: '',
        classList: { add() {}, toggle() {} },
        setAttribute() {},
        addEventListener(type, listener) { listeners.set(id + ':' + type, listener); },
        getBoundingClientRect() {
          const index = elements.get('messages')?.children.indexOf(this) ?? -1;
          const top = index < 0 ? 0 : index * 125 - elements.get('messages').scrollTop;
          return { top, bottom: top + 125 };
        },
        append(...nodes) { children.push(...nodes); },
        replaceChildren(...nodes) {
          children.splice(0, children.length, ...nodes);
          if (id === 'messages') renders++;
        },
        scrollTo({ top }) { this.scrollTop = top; },
      };
    }
    const document = {
      hidden: false,
      addEventListener(type, listener) { listeners.set(type, listener); },
      getElementById(id) {
        const message = elements.get('messages')?.children.find(node => node.id === id);
        if (message) return message;
        if (!elements.has(id)) elements.set(id, element(id));
        return elements.get(id);
      },
      createElement: () => element(''),
      createTextNode: text => text,
    };
    const schedule = (callback, delay, repeat = false) => {
      const id = ++nextTimer;
      timers.set(id, { callback, at: now + delay, interval: repeat ? delay : 0 });
      return id;
    };
    const context = {
      document,
      AbortController,
      window: { addEventListener() {} },
      location: { hash: '' },
      localStorage: { getItem: () => null },
      setTimeout: schedule,
      setInterval: (callback, delay) => schedule(callback, delay, true),
      clearTimeout: id => timers.delete(id),
      async fetch(path, options) {
        assert.equal(path, '/api/chat/messages');
        requests.push(now);
        const snapshot = structuredClone(feed);
        if (deferred) {
          await Promise.race([deferred, new Promise((_, reject) => {
            options?.signal?.addEventListener('abort', () => reject(options.signal.reason), { once: true });
          })]);
        }
        return { ok: !failed, json: async () => ({ messages: snapshot }) };
      },
    };
    vm.runInNewContext(script, context);
    tabs.push({
      document, requests, elements,
      renders: () => renders,
      trigger: (type, id = '') => listeners.get(id ? id + ':' + type : type)?.(),
      fail: value => { failed = value; },
      pause: () => {
        let resolve;
        deferred = new Promise(done => { resolve = done; });
        return () => { deferred = null; resolve(); };
      },
    });
  }

  const flush = () => new Promise(resolve => setImmediate(resolve));
  async function run(until) {
    await flush();
    while (true) {
      const job = [...timers].filter(([, timer]) => timer.at <= until)
        .sort(([, a], [, b]) => a.at - b.at)[0];
      if (!job) break;
      const [id, timer] = job;
      now = timer.at;
      if (timer.interval) timer.at += timer.interval;
      else timers.delete(id);
      timer.callback();
      await flush();
    }
    now = until;
  }

  return { tabs, run, flush, publish: next => { feed = next; } };
}

test('ten idle visible chat tabs slow to ten seconds without redrawing unchanged messages', async t => {
  const { tabs, run } = createTabs(10);
  await run(120000);
  const requests = tabs.reduce((sum, tab) => sum + tab.requests.length, 0);
  const renders = tabs.reduce((sum, tab) => sum + tab.renders(), 0);
  t.diagnostic('Ten visible tabs, two minutes: ' + requests + ' reads, ' + renders + ' renders.');
  assert.equal(requests, 140);
  assert.equal(renders, 10);
});

test('chat renders edits and deletions, preserves a reading anchor, and wakes a hidden tab', async () => {
  const { tabs: [tab], run, publish, flush } = createTabs(1);
  const first = fixture('initial');
  const second = fixture('second');
  const third = fixture('third');
  publish([first, second, third]);
  await run(5000);

  const messages = tab.elements.get('messages');
  messages.scrollTop = 145;
  publish([second, { ...third, text: 'edited without changing timestamp' }, fixture('new')]);
  await run(10000);
  assert.equal(messages.children.some(node => node.id === 'msg-initial'), false);
  assert.equal(messages.children.find(node => node.id === 'msg-third').children[1].textContent,
    'edited without changing timestamp');
  assert.equal(messages.scrollTop, 20);
  assert.equal(tab.elements.get('chatNewBtn').hidden, false);

  tab.document.hidden = true;
  tab.trigger('visibilitychange');
  const requests = tab.requests.length;
  await run(60000);
  assert.equal(tab.requests.length, requests);
  tab.document.hidden = false;
  tab.trigger('visibilitychange');
  await flush();
  assert.equal(tab.requests.at(-1), 60000);
});

test('manual chat refresh queued behind a read gets fresh data and recovers a transient failure', async () => {
  const { tabs: [tab], run, publish, flush } = createTabs(1);
  await run(0);
  const resume = tab.pause();
  await run(5000);
  publish([fixture('fresh')]);
  const refresh = tab.trigger('click', 'refreshBtn');
  assert.equal(tab.requests.length, 2);
  resume();
  await refresh;
  assert.equal(tab.requests.length, 3);
  assert.equal(tab.elements.get('messages').children.some(node => node.id === 'msg-fresh'), true);

  tab.fail(true);
  await run(10000);
  assert.equal(tab.elements.get('messages').children.some(node => node.id === 'msg-fresh'), true);
  tab.fail(false);
  await run(15000);
  await flush();
  assert.equal(tab.requests.at(-1), 15000);
});

test('a hung chat poll times out and releases the queued refresh', async () => {
  const { tabs: [tab], run, publish } = createTabs(1);
  await run(0);
  const resume = tab.pause();
  await run(5000);
  publish([fixture('after-timeout')]);
  const refresh = tab.trigger('click', 'refreshBtn');
  await run(17000);
  assert.deepEqual(tab.requests, [0, 5000, 17000]);
  resume();
  await refresh;
  assert.equal(tab.elements.get('messages').children.some(node => node.id === 'msg-after-timeout'), true);
});
