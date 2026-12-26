// Shared by the browser and Worker. Inspect encoded paths without rewriting
// query strings or fragments (including signed download parameters).
const base = "https://return.invalid";
const unsafe = /[\\\x00-\x1f\x7f]/;

function classify(path) {
  for (let i = 0; i < 5; i++) {
    if (unsafe.test(path) || path.startsWith("//") || /%(?![a-f\d]{2})/i.test(path) && i === 0) return "blocked";
    const normalized = new URL(path, base).pathname;
    if (normalized.startsWith("//")) return "blocked";
    if (/^\/login(?:\.html)?(?:\/|$)/i.test(normalized)) return "login";
    if (/^\/api\/auth(?:\/|$)/i.test(normalized)) return "blocked";
    if (!/%[a-f\d]{2}/i.test(path)) return "internal";
    path = decodeURIComponent(path);
  }
  return "blocked";
}

export function isLoginPage(path) {
  try { return classify(path) === "login"; }
  catch { return false; }
}

export function safeNext(value) {
  // Unwrap only legacy login wrappers. Reject ambiguous or oversized input
  // instead of truncating it into a different destination.
  try {
    for (let depth = 0; depth <= 10; depth++) {
      if (typeof value !== "string" || value.length > 8192 || unsafe.test(value)) return "/";
      if (!value.startsWith("/") && /^%2f/i.test(value)) value = decodeURIComponent(value);
      if (!value.startsWith("/") || value.startsWith("//") || unsafe.test(value)) return "/";
      const url = new URL(value, base);
      if (url.origin !== base) return "/";
      const kind = classify(url.pathname);
      if (kind === "blocked") return "/";
      const targets = url.searchParams.getAll("next");
      if (kind === "login") {
        if (targets.length !== 1) return "/";
        value = targets[0];
        continue;
      }
      if (targets.length) url.searchParams.delete("next");
      const target = url.pathname + url.search + url.hash;
      return target.length <= 1000 ? target : "/";
    }
  } catch {
    // Malformed escapes are not a return destination.
  }
  return "/";
}

export function loginHref(target) {
  return "/login?next=" + encodeURIComponent(safeNext(target));
}

export function queryNext(params) {
  const values = params.getAll("next");
  return values.length === 1 ? safeNext(values[0]) : "/";
}
