export const pageCount = size => Math.ceil(size / 100);
export const esc = s => String(s ?? "").replace(/[&<>"']/g, c =>
  ({"&":"&amp;","<":"&lt;",">":"&gt;",'"':"&quot;","'":"&#39;"}[c]));

export function pageHref(section, brand, page) {
  const base = brand ? `/${section}/company?brand=${encodeURIComponent(brand)}`
    : section === "bios" ? "/bios/" : "/boardview/directory";
  return page === 1 ? base : base + (brand ? "&" : "?") + "page=" + page;
}

export function assetPath(section, brand, page) {
  return "/data/catalog-pages/" + section + "-" + (brand ? encodeURIComponent(brand.toLowerCase()) : "all-files") + "-" + page + ".json";
}

export function pageNumber(url, size) {
  const values = url.searchParams.getAll("page");
  if (!values.length) return 1;
  return values.length === 1 && /^[1-9]\d*$/.test(values[0]) && Number(values[0]) <= pageCount(size)
    ? Number(values[0]) : 0;
}

export function pager(section, brand, current, count) {
  if (count < 2) return "";
  const link = (n, text, rel = "") =>
    `<a class="pageBtn" href="${esc(pageHref(section,brand,n))}"${rel ? ' rel="'+rel+'"' : ''}>${text}</a>`;
  const out = [];
  if (current > 1) out.push(link(current - 1, "السابق", "prev"));
  let previous = 0;
  for (let n=1; n<=count; n++) {
    if (n !== 1 && n !== count && Math.abs(n-current) > 2) continue;
    if (n > previous + 1) out.push('<span aria-hidden="true">…</span>');
    out.push(n === current ? `<span class="pageBtn active" aria-current="page">${n}</span>` : link(n,n));
    previous = n;
  }
  if (current < count) out.push(link(current + 1, "التالي", "next"));
  return '<nav class="pagination catalogPager" aria-label="صفحات الملفات">' + out.join(" ") + "</nav>";
}
