import assert from "node:assert/strict";
import fs from "node:fs";
import test from "node:test";
import vm from "node:vm";

const read = file => fs.readFileSync(new URL("../" + file, import.meta.url), "utf8");
const analytics = read("public/analytics-consent.js");
const worker = read("src/index.js");

function analyticsFixture() {
  const measurementId = /const GA_ID = "([^"]+)"/.exec(worker)[1];
  let state = 0;
  let observedConsent;
  const requests = [];
  const storageWrites = [];
  const window = {
    __tcfapi(command, version, callback) { observedConsent = callback; },
  };
  const document = {
    currentScript: { dataset: { measurementId } },
    createElement(tag) { return { tag }; },
    head: {
      append(script) {
        requests.push(script.src);
        // Stub the vendor, including observable storage, with no network access.
        storageWrites.push("fixture-analytics-cookie");
      },
    },
  };
  vm.runInNewContext(analytics, { window, document });
  return {
    window, requests, storageWrites, measurementId,
    decide(next, eventStatus) {
      state = next;
      const provider = window.googlefc;
      provider.ConsentModePurposeStatusEnum = { GRANTED: 1 };
      provider.getGoogleConsentModeValues = () => ({ analyticsStoragePurposeConsentStatus: state });
      const queued = provider.callbackQueue.splice(0);
      for (const callbacks of queued) {
        callbacks.CONSENT_MODE_DATA_READY?.();
        callbacks.CONSENT_API_READY?.();
      }
      if (eventStatus) {
        observedConsent({ eventStatus }, true);
        for (const callbacks of provider.callbackQueue.splice(0)) callbacks.CONSENT_MODE_DATA_READY?.();
      }
    },
  };
}

test("Worker renders a local Analytics loader and preserves the first-party visit counter", () => {
  assert.match(worker, /src="\/analytics-consent\.js" data-measurement-id="\$\{GA_ID\}"/);
  assert.doesNotMatch(worker, /<script[^>]+src="https:\/\/www\.googletagmanager\.com\/gtag/);
  assert.match(worker, /fetch\('\/api\/stats\/visit'/);
});

test("no Analytics load, storage or event queue for absent, denied or unknown consent", () => {
  const f = analyticsFixture();
  for (const state of [undefined, 2, 0, 3, 4]) {
    if (state !== undefined) f.decide(state, "useractioncomplete");
    assert.equal(f.requests.length, 0);
    assert.equal(f.storageWrites.length, 0);
    assert.equal(f.window.dataLayer, undefined);
    assert.equal(f.window.gtag, undefined);
  }
});

test("grant loads Analytics once with the existing ID, withdrawal gates further events", () => {
  const f = analyticsFixture();
  f.decide(1, "useractioncomplete");
  assert.deepEqual(f.requests, ["https://www.googletagmanager.com/gtag/js?id=" + f.measurementId]);
  assert.equal(f.storageWrites.length, 1);
  assert.equal(f.window.dataLayer[0][2].ad_storage, "denied");
  f.window.gtag("event", "before-withdrawal");
  const before = f.window.dataLayer.length;
  f.decide(2, "cmpuishown");
  f.decide(2, "useractioncomplete");
  assert.equal(f.window["ga-disable-" + f.measurementId], true);
  f.window.gtag("event", "after-withdrawal");
  assert.equal(f.window.dataLayer.length, before);
  f.decide(1, "useractioncomplete");
  assert.equal(f.window["ga-disable-" + f.measurementId], false);
  assert.equal(f.requests.length, 1);
});

test("every Arabic privacy heading and paragraph has an English translation", () => {
  const article = /<article class="policyBox">([\s\S]*?)<\/article>/.exec(read("public/privacy.html"))[1];
  const dictionary = read("public/i18n-extra.js").split("// Privacy")[1].split("// Terms")[0];
  const keys = new Map([...dictionary.matchAll(/^\s*("(?:[^"\\]|\\.)*"): ("(?:[^"\\]|\\.)*"),$/gm)]
    .map(([,key, value]) => [JSON.parse(key), JSON.parse(value)]));
  const lines = [...article.matchAll(/<(?:h2|p)>([^<]+)<\/(?:h2|p)>/g)];
  assert.equal(lines.length, 11);
  for (const [, text] of lines) assert.match(keys.get(text) ?? "", /[A-Za-z]{3,}/);
});

test("language selection persists through the application's reload path", () => {
  const source = read("public/i18n.js");
  const saved = new Map();
  let reloads = 0;
  function boot() {
    const window = { dispatchEvent() {} };
    const html = {};
    vm.runInNewContext(source, {
      window, localStorage: { getItem: key => saved.get(key), setItem: (key, value) => saved.set(key, value) },
      location: { reload() { reloads++; } },
      document: { documentElement: html, body: { style: {} }, readyState: "complete", querySelector: () => null },
      Node: { TEXT_NODE: 3, ELEMENT_NODE: 1, DOCUMENT_FRAGMENT_NODE: 11 },
      CustomEvent: class {}, MutationObserver: class { observe() {} },
    });
    return { window, html };
  }
  let page = boot();
  assert.equal(page.html.lang, "ar");
  page.window.PCBRLanguage.set("en");
  page = boot();
  assert.equal(page.html.lang, "en");
  assert.equal(page.html.dir, "ltr");
  page.window.PCBRLanguage.set("ar");
  page = boot();
  assert.equal(page.html.lang, "ar");
  assert.equal(page.html.dir, "rtl");
  assert.equal(reloads, 2);
});
