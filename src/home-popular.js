import { popularCards } from "../public/home-cards.js";

const endpoint = "/api/stats/top?limit=6&include=boards";
const freshTTL = 3600;
const backupTTL = 7 * 86400;

function render(data, source) {
  return { source, html: popularCards(data), total: data.total };
}

async function cached(cache, key, source) {
  try {
    const response = await cache.match(key);
    return response && render(await response.json(), source);
  } catch {
    return null;
  }
}

async function save(cache, key, data, ttl) {
  await cache.put(key, Response.json(data, {
    headers: { "Cache-Control": "public, max-age=" + ttl },
  }));
}

export async function homeRanking(url, ctx, internal, cache = caches.default, timeout = 800) {
  // One public ranking per origin and edge location. No cookies or query variants.
  const key = url.origin + "/api/stats/__home-top-v2";
  const backup = key + "-last-good";
  const hit = await cached(cache, key, "hit");
  if (hit) return hit;

  const controller = new AbortController();
  let timer;
  try {
    const deadline = new Promise((_, reject) => {
      timer = setTimeout(() => {
        controller.abort();
        reject(new Error("Ranking timeout"));
      }, timeout);
    });
    const request = new Request(url.origin + endpoint,
      { signal: controller.signal, redirect: "manual" });
    const load = async () => {
      const response = await internal(request);
      if (!response.ok) throw new Error("Ranking unavailable");
      return response.json();
    };
    const data = await Promise.race([load(), deadline]);
    const result = render(data, "fresh");
    ctx.waitUntil(Promise.allSettled([
      save(cache, key, data, freshTTL), save(cache, backup, data, backupTTL),
    ]));
    return result;
  } catch {
    const stale = await cached(cache, backup, "stale");
    return stale || { source: "directory" };
  } finally {
    clearTimeout(timer);
  }
}

export function homepageRanking(url, env, ctx, router, cache = caches.default) {
  return homeRanking(url, ctx, req => router.fetch(req, env, ctx), cache);
}

export function injectRanking(rewriter, ranking) {
  rewriter.on("#popularFiles", {
    element(el) {
      el.setAttribute("data-ranking", ranking.source);
      // The static HTML already contains the directory link.
      if (ranking.html) el.setInnerContent(ranking.html, { html: true });
    },
  });
  if (Number.isSafeInteger(ranking.total) && ranking.total > 0) {
    rewriter.on("#downloadTotal", {
      element(el) {
        el.removeAttribute("hidden");
        el.setInnerContent(ranking.total.toLocaleString("ar") + " تنزيل مسجّل");
      },
    });
  }
}
