import { boardPath, fileKey } from "./board-catalog.js";
import { shortModel, byteCount, extension, boardDisplayIdentity, safeBiosUrl, safeOriginalVideo } from "./board-reference.js";
import { priorityBoardPages } from "./seo-priority.js";

const numberFormat = new Intl.NumberFormat("en-US");
const esc = value => String(value ?? "").replace(/[&<>"']/g, c => ({
  "&":"&amp;", "<":"&lt;", ">":"&gt;", '"':"&quot;", "'":"&#039;"
}[c]));
const label = (ar, en) => '<span class="bvr-label"><span class="bvr-ar" lang="ar">' + esc(ar) +
  '</span><span class="bvr-en" lang="en">' + esc(en) + '</span></span>';
const icons = {
  download:'<path d="M12 3v12m-5-5 5 5 5-5M4 17v4h16v-4"/>',
  activity:'<path d="M3 12h4l3-8 4 16 3-8h4"/>',
  file:'<path d="M6 3h8l5 5v13H6zM14 3v6h5M9 13h7m-7 4h7"/>',
  link:'<path d="M10 13a4 4 0 0 0 6 0l3-3a4 4 0 0 0-6-6l-2 2m3 5a4 4 0 0 0-6 0l-3 3a4 4 0 0 0 6 6l2-2"/>',
  layers:'<path d="m3 8 9-5 9 5-9 5zM3 12l9 5 9-5M3 16l9 5 9-5"/>',
  play:'<rect x="3" y="5" width="18" height="14" rx="3"/><path d="m10 9 5 3-5 3z"/>'
};
const icon = name => '<svg class="bvr-icon" aria-hidden="true" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linecap="round" stroke-linejoin="round">' + icons[name] + '</svg>';
const sectionTitle = (name, ar, en) => '<h2 class="bvr-section-title"><span class="bvr-icon-box">' + icon(name) + '</span>' + label(ar,en) + '</h2>';
function validImage(value) {
  return typeof value === "string" && /^[^/\\]+\.(?:webp|png|jpe?g|avif)$/i.test(value);
}
function renderPhoto(reference, name) {
  if (!validImage(reference.image)) return "";
  const url = "/images/" + encodeURIComponent(reference.image);
  return '<figure class="bvr-photo"><img data-bvr-photo src="' + esc(url) + '" alt="' + esc("صورة اللوحة " + name) +
    '" data-bvr-alt-en="' + esc("Board photo " + name) + '" width="640" height="480" decoding="async" fetchpriority="high"></figure>';
}
function biosSection(reference) {
  const verified = (reference.verifiedBios || []).filter(b => safeBiosUrl(b.url));
  const found = (reference.searchBios || []).filter(b => safeBiosUrl(b.url));
  if (!verified.length && !found.length) return "";
  const list = (items, cls) => '<ul class="bvr-link-list">' + items.map(b =>
    '<li><a class="' + cls + '" href="' + esc(safeBiosUrl(b.url)) + '" target="_blank" rel="noopener noreferrer"><bdi>' +
    esc(b.file) + '</bdi> <span aria-hidden="true">↗</span></a></li>').join("") + '</ul>';
  return '<section class="bvr-panel" id="bios-links">' + sectionTitle("link","ملفات BIOS","BIOS files") +
    (verified.length ? '<div class="bvr-badge bvr-confirmed">' + label("توافق موثق","Documented compatibility") + '</div>' + list(verified,"bvr-confirmed-link") : "") +
    (found.length ? '<div class="bvr-badge">' + label("نتائج بحث بالموديل","Model search results") + '</div><p class="bvr-muted">' +
      label("تشابه الموديل لا يثبت توافق BIOS. طابق رقم اللوحة والمراجعة قبل الاستخدام.","A model match does not establish BIOS compatibility. Verify board number and revision before use.") +
      '</p>' + list(found,"bvr-result-link") : "") +
    (reference.searchTerm ? '<a class="bvr-text-link" href="/bios/?q=' + encodeURIComponent(reference.searchTerm) + '">' +
      label("بحث في كتالوج BIOS","Search the BIOS catalog") + ' <span aria-hidden="true">←</span></a>' : "") + '</section>';
}
function relatedSection(reference) {
  const related = (reference.related || []).filter(r => r.path !== reference.peer?.path && /^\/boardview\/item\/[a-z0-9]+\/[a-z0-9-]+$/i.test(r.path));
  if (!related.length) return "";
  return '<section class="bvr-panel" id="related-boards">' + sectionTitle("layers","اللوحات والمراجعات المرتبطة","Related boards and revisions") +
    '<p class="bvr-muted">' + label("سجلات تحمل تسمية موديل متشابهة. تحقق من رقم اللوحة والمراجعة لكل ملف.","Records with a similar model designation. Check each board number and revision.") +
    '</p><ul class="bvr-link-list">' + related.map(r => '<li><a href="' + esc(r.path) + '"><bdi>' +
      esc(r.title) + '</bdi>' + (r.revision ? ' <small><bdi>' + esc(r.revision) + '</bdi></small>' : "") +
      '</a></li>').join("") + '</ul></section>';
}
function fileFacts(board, reference) {
  const ext = extension(board), size = byteCount(board);
  const sha = /^[a-f0-9]{64}$/i.test(board.sha256 || "") ? board.sha256 : "";
  const archive = ext === "RAR" || ext === "ZIP";
  const rows = [
    ["امتداد الملف","File extension",ext],
    ["حجم الملف","File size",size],
  ].filter(([, ,v]) => v).map(([ar,en,v]) =>
    '<div class="bvr-field"><small>' + label(ar,en) + '</small><strong><bdi>' + esc(v) + '</bdi></strong></div>').join("");
  const checksum = sha ? '<details class="bvr-filename"><summary>' +
    label("التحقق من الملف بواسطة SHA-256","Check the file with SHA-256") +
    '</summary><code dir="ltr">' + esc(sha) + '</code><p class="bvr-muted">' +
    (archive ? label("قارن بصمة الأرشيف قبل فك الضغط. لكل ملف داخله بصمته الخاصة.","Compare the archive before extraction. Files inside have their own hashes.") :
      label("قارن هذه البصمة ببصمة الملف بعد التنزيل.","Compare this hash with the downloaded file.")) + '</p></details>' : "";
  const peer = reference.peer;
  let comparison = "";
  if (peer && /^\/boardview\/item\/[a-z0-9]+\/[a-z0-9-]+$/i.test(peer.path)) {
    const status = peer.comparison === "same"
      ? label("تتطابق البصمتان المسجلتان.","The recorded SHA-256 hashes match.")
      : peer.comparison === "different"
        ? label("تختلف بصمتا الملفين رغم تطابق بيانات الفهرس.","The file hashes differ despite matching catalog fields.")
        : label("لا تتوفر بصمتان للمقارنة.","Both hashes are required for comparison.");
    comparison = '<p data-catalog-peer class="bvr-muted bvr-peer">' + label("سجل بنفس بيانات اللوحة","Same catalog identity") +
      ' · <a href="' + esc(peer.path) + '"><bdi>' + esc(peer.file) + '</bdi></a> ' + status + '</p>';
  }
  return '<div data-file-facts><div class="bvr-fields">' + rows + '</div>' + checksum + comparison + '</div>';
}

function browseLinks(reference) {
  const known = new Set((reference.related || []).map(item => item.path));
  if (reference.peer) known.add(reference.peer.path);
  const links = (reference.browse || []).filter(item => !known.has(item.path) &&
    /^\/boardview\/item\/[a-z0-9]+\/[a-z0-9-]+$/i.test(item.path));
  if (!links.length) return "";
  return '<nav class="bvr-panel">' + sectionTitle("layers","تصفح فهرس الشركة","Browse the company catalog") +
    '<ul class="bvr-link-list">' + links.map(item => '<li><a href="' + esc(item.path) +
      '"><bdi>' + esc(item.title) + '</bdi></a></li>').join("") + '</ul></nav>';
}
function existingSeoLinks(board, priority, suggestions, reference) {
  if (priority) {
    const checks = priority.checks.map(check => '<li>' + esc(check) + '</li>').join("");
    const links = priority.links.map(([href, title]) => '<li><a href="' + esc(href) + '">' + esc(title) + '</a></li>').join("");
    return '<section class="bvr-panel" lang="ar" dir="rtl"><h2 class="bvr-section-title">' + esc(priority.sectionTitle) +
      '</h2><ol>' + checks + '</ol><ul class="bvr-link-list">' + links + '</ul></section>';
  }
  const company = '/boardview/company?brand=' + encodeURIComponent(board.brand || "");
  return '<section class="bvr-panel">' + sectionTitle("link","روابط فهرس BoardView","BoardView catalog links") +
    '<ul class="bvr-link-list"><li><a href="' + esc(company) + '">' + label("ملفات الشركة","Manufacturer files") +
    '</a></li><li><a href="/boardview/directory">' + label("فهرس جميع الموديلات","All models") +
    '</a></li><li><a href="/boardview/featured">' + label("الملفات المختارة","Featured files") +
    '</a></li></ul>' + '</section>';
}

function fileLinks(reference) {
  if (!reference.fileLinks?.length) return "";
  const links = reference.fileLinks.map(item => '<li><a href="' + esc(item.path) + '"><bdi>' +
    esc(item.title) + '</bdi></a></li>').join("");
  return '<section class="bvr-panel" id="related-files">' +
    (reference.unclassifiedLinks ? sectionTitle("link","ملفات أخرى من القسم غير المصنّف","Other uncategorized files") :
      sectionTitle("link","ملفات ذات صلة","Related files")) +
    '<ul class="bvr-link-list">' + links + '</ul><p class="bvr-muted">' +
    label("روابط للتصفّح. تحقّق من رقم اللوحة والمراجعة قبل استخدام الملف.","Check board number and revision before use.") + '</p></section>';
}
export function renderBoardPage(board, reference = {}, suggestions = []) {
  const display = boardDisplayIdentity(board), priority = priorityBoardPages.get(board.file);
  const brandPath = "/boardview/company?brand=" + encodeURIComponent(display.brand);
  const name = display.brand + " " + shortModel(display);
  const heading = priority?.title || reference.variantTitle || name;
  const canonical = "https://pcbrlab.com" + boardPath(board), download = "/download/" + fileKey(board.file);
  const facts = [board.board && !heading.includes(board.board) && ("رقم اللوحة " + board.board),
    board.revision && !heading.includes(board.revision) && ("المراجعة " + board.revision),
    extension(board), byteCount(board)].filter(Boolean);
  const description = priority?.description || ("ملف BoardView للوحة " + heading +
    (facts.length ? " — " + facts.join("، ") : "") + ". " +
    (reference.peer ? "قارن بيانات الملف بالسجل المماثل قبل التنزيل." :
     reference.related?.length ? "راجع السجلات ذات الموديل المشابه وطابق رقم اللوحة والمراجعة." :
     reference.searchBios?.length ? "تتوفر نتائج بحث BIOS بالموديل دون تأكيد التوافق." :
     "طابق الموديل ورقم اللوحة قبل الاستخدام."));
  const photo = renderPhoto(reference, name);
  const fields = [
    ["الشركة","Manufacturer",display.brand], ["الموديل","Model",display.model],
    ["رقم اللوحة","Board number",board.board], ["المراجعة","Revision",board.revision],
    ["المنصة","Platform",board.platform], ["نوع الملف","File type",board.type || "BoardView"],
  ].filter(([, ,v]) => typeof v === "string" && v.trim()).map(([ar,en,v]) =>
    '<div class="bvr-field"><small>' + label(ar,en) + '</small><strong><bdi>' + esc(v) + '</bdi></strong></div>').join("");
  const metrics = reference.metrics;
  const metricLabels = [["components","المكونات","Components"],["pads","نقاط التوصيل","Connection points"],["nets","الشبكات المسماة","Named nets"]];
  const metricSection = metrics ? '<section class="bvr-panel" id="technical">' + sectionTitle("activity","المؤشرات الفنية","Technical metrics") +
    '<div class="bvr-metrics">' + metricLabels.map(([key,ar,en]) => '<div class="bvr-metric"><b dir="ltr">' +
      numberFormat.format(metrics[key]) + '</b><small>' + label(ar,en) + '</small></div>').join("") +
    '</div></section>' : "";
  const videoUrl = safeOriginalVideo(reference.video?.url);
  const videoSection = videoUrl ? '<section class="bvr-panel">' + sectionTitle("play","فيديو الصيانة الأصلي","Original repair video") +
    '<a class="bvr-text-link" href="' + esc(videoUrl) + '" target="_blank" rel="noopener noreferrer">' +
    esc(reference.video.title || "YouTube") + ' ↗</a></section>' : "";
  const side = biosSection(reference) + relatedSection(reference) + videoSection;
  const structured = JSON.stringify({
    "@context":"https://schema.org", "@type":"WebPage", name:heading, url:canonical, description,
    isPartOf:{"@type":"WebSite",name:"PC Board Repair",url:"https://pcbrlab.com/"},
    breadcrumb:{"@type":"BreadcrumbList",itemListElement:[
      {"@type":"ListItem",position:1,name:"الرئيسية",item:"https://pcbrlab.com/"},
      {"@type":"ListItem",position:2,name:display.brand,item:"https://pcbrlab.com"+brandPath},
      {"@type":"ListItem",position:3,name:heading,item:canonical}
    ]}
  }).replace(/</g, "\\u003c");
  return '<!doctype html><html lang="ar" dir="rtl"><head><meta charset="utf-8"><script>try{if(localStorage.getItem("pcbr-language")==="en"){document.documentElement.lang="en";document.documentElement.dir="ltr"}}catch(e){}</script><meta name="viewport" content="width=device-width,initial-scale=1">' +
    '<title>' + esc(heading + " BoardView | PC Board Repair") + '</title><meta name="description" content="' + esc(description) + '">' +
    '<meta name="robots" content="index,follow"><link rel="canonical" href="' + esc(canonical) + '">' +
    '<meta property="og:title" content="' + esc(heading) + '"><meta property="og:description" content="' + esc(description) + '">' +
    '<meta property="og:type" content="website"><meta property="og:url" content="' + esc(canonical) + '">' +
    '<link rel="stylesheet" href="/style.css"><link rel="stylesheet" href="/boardview-extra.css"><link rel="stylesheet" href="/board-reference.css">' +
    '<script defer src="/board-reference.js"></script><script type="application/ld+json">' + structured + '</script></head><body>' +
    '<header><a class="logo" href="/">⚙️ PC Board Repair</a><nav><a href="/">' + label("الرئيسية","Home") +
    '</a><a href="/boardview/">BoardView</a><a href="/bios/">BIOS</a><a href="/community">' + label("غرفة الصيانة","Repair room") +
    '</a><a href="/contact">' + label("اتصل بنا","Contact") + '</a></nav>' +
    '<div class="languageBox bvr-language"><label><span class="bvr-sr">Language</span><select class="languageSelect" aria-label="اللغة / Language"><option value="ar">العربية</option><option value="en">English</option></select></label></div></header>' +
    '<main class="wrap bvr-wrap"><div class="crumb bvr-crumb"><a href="/">' + label("الرئيسية","Home") + '</a><span>←</span><a href="' + esc(brandPath) + '">' + esc(display.brand) + '</a><span>←</span><a aria-current="page" href="' + esc(boardPath(board)) + '"><bdi>' +
    esc(heading) + '</bdi></a></div><article class="bvr-hero' + (photo ? " bvr-has-photo" : "") + '"><div class="bvr-hero-copy">' +
    '<div class="bvr-kicker">BoardView</div><span class="brandTag"><bdi>' + esc(display.brand) + '</bdi></span>' +
    '<h1><bdi>' + esc(heading) + '</bdi></h1><p class="bvr-muted">' +
    label("مرجع ملف اللوحة وبياناته الفنية وروابطه المرتبطة.","Board file reference, technical details and related links.") +
    '</p><div class="bvr-actions"><a class="btn downloadTrack bvr-download" data-brand="' + esc(display.brand) +
    '" data-model="' + esc(display.model) + '" href="' + esc(download) + '" download>' + icon("download") +
    label("تحميل BoardView","Download BoardView") + '</a></div></div>' + photo + '</article>' +
    '<div class="bvr-layout' + (side ? " bvr-has-side" : "") + '"><div class="bvr-main">' + metricSection +
    '<section class="bvr-panel">' + sectionTitle("file","هوية اللوحة والملف","Board and file identity") +
    '<div class="bvr-fields">' + fields + '</div><details class="bvr-filename"><summary>' + label("اسم الملف الأصلي","Original filename") +
    '</summary><code dir="ltr">' + esc(board.file) + '</code></details>' +
    fileFacts(board, reference) +
    (display.classificationEvidence ? '<p class="bvr-muted">' + label("تصنيف الموديل وفق صفحة الشركة. اسم الملف الأصلي محفوظ كما هو.","Model classification follows the manufacturer’s product page. The original filename is preserved.") +
      ' <a href="' + esc(display.classificationEvidence) + '" target="_blank" rel="noopener noreferrer">ASRock ↗</a></p>' : "") +
    '</section>' + existingSeoLinks(board, priority, suggestions, reference) + browseLinks(reference) + '<p class="bvr-warning">' + label("تحقق من الشركة والموديل ورقم اللوحة والمراجعة قبل استخدام أي ملف. احتفظ بنسخة احتياطية قبل البرمجة.","Verify the manufacturer, model, board number and revision before using any file. Keep a backup before programming.") +
    '</p></div>' + (side ? '<aside class="bvr-side">' + side + '</aside>' : "") + '</div>' + fileLinks(reference) + '</main>' +
    '<footer><div class="footerLinks"><a href="/community">' + label("غرفة الصيانة","Repair room") + '</a><a href="/about">' + label("من نحن","About") +
    '</a><a href="/contact">' + label("اتصل بنا","Contact") + '</a><a href="/privacy">' + label("سياسة الخصوصية","Privacy Policy") +
    '</a><a href="/terms">' + label("شروط الاستخدام","Terms of Use") + '</a></div><div>© 2026 PC Board Repair</div></footer>' +
    '<script>document.addEventListener("click",e=>{const a=e.target.closest(".downloadTrack");if(a&&typeof gtag==="function")gtag("event","boardview_download",{board_brand:a.dataset.brand||"",board_model:a.dataset.model||"",file_name:a.getAttribute("href")||""});});</script></body></html>';
}
