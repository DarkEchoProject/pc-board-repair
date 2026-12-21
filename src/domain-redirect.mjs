// Move public document URLs only. Keep existing API, OAuth, admin and
// protected download requests on their original host so cookies remain valid.
const PRIMARY = "https://pcbrlab.com";
const ALIASES = new Set([
  "pc-board-repair.alinasser00001.workers.dev",
  "www.pcbrlab.com",
]);
const PRIVATE = /^\/(?:api|download|downloads|admin|login)(?:\/|\.html|$)/i;
const PUBLIC_SECTION = /^\/(?:boardview|bios|diagnostics|component-testing|market)(?:\/|\.html|$)/i;
const PUBLIC_ROOT_PAGE = /^\/(?:about|contact|community|privacy|terms|disclaimer|copyright|content-sources|rights-report|search)(?:\/|\.html)?$/i;

export function primaryPageRedirect(url, method) {
  if (url.protocol === "http:" && (url.hostname === "pcbrlab.com" || ALIASES.has(url.hostname))) {
    const secure = new URL(url);
    secure.protocol = "https:";
    return primaryPageRedirect(secure, method) || secure.toString();
  }
  if (!ALIASES.has(url.hostname) || (method !== "GET" && method !== "HEAD")) return null;
  const path = url.pathname;
  if (PRIVATE.test(path)) return null;
  const isDocument = !/\.[^/]+$/.test(path) || /\.html$/i.test(path);
  if (path !== "/" && path !== "/sitemap.xml" &&
      !(isDocument && (PUBLIC_SECTION.test(path) || PUBLIC_ROOT_PAGE.test(path))) &&
      !/^\/[^/]+\.html$/i.test(path)) return null;
  return PRIMARY + path + url.search;
}
