import { homepageRanking, injectRanking } from "./home-popular.js";
import { loginHref } from "../public/login-return.js";
import baseWorker, { ChatRoom } from "./seo-entry.js";
import { serveLatestYouTubeVideos } from "./youtube-latest.js";
import { primaryPageRedirect } from "./domain-redirect.mjs";

export { ChatRoom };

class HeaderUiHead {
  constructor(showAdSpaces, isBiosPage) {
    this.showAdSpaces = showAdSpaces;
    this.isBiosPage = isBiosPage;
  }

  element(element) {
    element.append('<script>try{document.documentElement.dataset.theme=localStorage.getItem("pcbr-theme")==="light"?"light":"dark"}catch(e){document.documentElement.dataset.theme="dark"}</script><link rel="stylesheet" href="/theme.css?v=20261105-3"><script src="/theme.js?v=20261105-3" defer></script>', { html: true });
    element.append('<script src="/youtube-integration.js?v=20261231-2" defer></script>', { html: true });
    if (this.showAdSpaces) {
      if (this.isBiosPage) element.append('<script src="/bios-download-stats.js?v=20261119-1" defer></script>', { html: true });
      element.append('<script src="/site-notice.js?v=20261118-1" defer></script>', { html: true });
      element.append('<link rel="stylesheet" href="/site-ads.css?v=20270101-1"><script src="/site-ads.js?v=20270101-3" defer></script>', { html: true });
    }
    element.append('<script defer src="https://static.cloudflareinsights.com/beacon.min.js" data-cf-beacon=\'{"token":"d776a04c82684fbaa3c8e9f78d77cb26"}\'></script>', { html: true });
  }
}

function biosAffiliateMarkup() {
  const href = "https://rzekl.com/g/1e8d114494625535cb9916525dc3e8/?ulp=https%3A%2F%2Far.aliexpress.com%2Fitem%2F32951973665.html%3Fspm%3Da2g0o.productlist.main.2.2b806c86km8mxK%26algo_pvid%3D7be5bda2-bc82-4f77-b908-5b9a06e13520%26algo_exp_id%3D7be5bda2-bc82-4f77-b908-5b9a06e13520-35%26pdp_ext_f%3D%257B%2522order%2522%253A%2522661%2522%252C%2522eval%2522%253A%25221%2522%252C%2522fromPage%2522%253A%2522search%2522%257D%26pdp_npi%3D6%2540dis%2521LBP%25215157526.38%25214570080.10%2521%2521%2521381.78%2521338.30%2521%25402141396c17986719629284595e0fb6%252112000030522016506%2521sea%2521LB%2521899997372%2521ACX%25211%25210%2521n_tag%253A-29919%253Bd%253Ab7fea21c%253Bm03_new_user%253A-29894%253BpisId%253A5000000218634689%26curPageLogUid%3D0X5Xct3qYrcw%26utparam-url%3Dscene%253Asearch%257Cquery_from%253A%257Cx_object_id%253A32951973665%257C_p_origin_prod%253A%26gatewayAdapt%3Dusa2ara4itemAdapt";
  return `<div class="pcbrAffiliateAd">
    <img class="pcbrAffiliateAd__photo" src="/images/affiliate/xgecu-t48.webp" alt="XGecu T48 Programmer" width="220" height="220" decoding="async">
    <div class="pcbrAffiliateAd__copy">
      <strong dir="ltr">XGecu T48</strong>
      <p class="pcbrAffiliateAd__ar">طوّر أدوات الصيانة لديك! اقرأ واكتب وتحقق من شرائح BIOS وSPI Flash وEEPROM المتوافقة.</p>
      <p class="pcbrAffiliateAd__en">Upgrade your repair toolkit! Read, write and verify compatible BIOS, SPI Flash and EEPROM chips.</p>
    </div>
    <a class="pcbrAffiliateAd__link" href="${href}" target="_blank" rel="sponsored noopener noreferrer"><b class="pcbrAffiliateAd__ar">السعر والخيارات على AliExpress</b><b class="pcbrAffiliateAd__en">See price &amp; options on AliExpress</b></a>
    <small class="pcbrAffiliateAd__note pcbrAffiliateAd__ar">قد نحصل على عمولة عند الشراء.</small>
    <small class="pcbrAffiliateAd__note pcbrAffiliateAd__en">We may earn a commission on purchases.</small>
  </div>`;
}

const HOME_AFFILIATE_OFFERS = {
  "top-square-1": {
    "title": "ZOYI ZT-98",
    "image": "zoyi-zt98.webp",
    "size": 220,
    "ar": "ابدأ تشخيص أعطال البورد بدقة: قياس الجهد والمقاومة وفحص الاستمرارية. اختر الموديل المناسب لورشتك.",
    "en": "Diagnose boards with voltage, resistance and continuity checks. Choose the model that suits your workbench.",
    "href": "https://rzekl.com/g/1e8d114494625535cb9916525dc3e8/?subid=home_multimeter&ulp=https%3A%2F%2Far.aliexpress.com%2Fitem%2F1005007865339719.html%3Fspm%3Da2g0o.productlist.main.4.5b7c6dd0NGoC1v%26algo_pvid%3Df8fa8798-291b-40fc-b8b7-14861b422390%26algo_exp_id%3Df8fa8798-291b-40fc-b8b7-14861b422390-3%26pdp_ext_f%3D%257B%2522order%2522%253A%2522597%2522%252C%2522eval%2522%253A%25221%2522%252C%2522fromPage%2522%253A%2522search%2522%257D%26pdp_npi%3D6%2540dis%2521LBP%25212490208.79%25211173307.35%2521%2521%2521184.00%252186.70%2521%25400be71e1e17987346748181186e0f24%252112000042603096719%2521sea%2521LB%2521899997372%2521ACX%25211%25210%2521n_tag%253A-29919%253Bd%253Ab7fea21c%253Bm03_new_user%253A-29894%253BpisId%253A5000000218634689%26curPageLogUid%3DEi1q0u8gvcuz%26utparam-url%3Dscene%253Asearch%257Cquery_from%253A%257Cx_object_id%253A1005007865339719%257C_p_origin_prod%253A"
  },
  "top-square-2": {
    "title": "FNIRSI HS-02A",
    "image": "fnirsi-hs02a.webp",
    "size": 420,
    "ar": "كاوية ذكية محمولة حتى 100 واط، للتحكم بحرارة اللحام وإصلاح المكونات الإلكترونية. تحقق من الملحقات المتاحة.",
    "en": "Portable smart soldering iron rated up to 100 W, with temperature control for electronics repair. Check available accessories.",
    "href": "https://rzekl.com/g/1e8d114494625535cb9916525dc3e8/?subid=home_soldering&ulp=https%3A%2F%2Far.aliexpress.com%2Fitem%2F1005013071611592.html%3Fspm%3Da2g0o.productlist.main.3.68aa59faXFDju2%26algo_pvid%3D0dc66181-4ca4-4ef5-90d0-2d03a25b5d41%26algo_exp_id%3D0dc66181-4ca4-4ef5-90d0-2d03a25b5d41-2%26pdp_ext_f%3D%257B%2522order%2522%253A%2522-1%2522%252C%2522eval%2522%253A%25221%2522%252C%2522fromPage%2522%253A%2522search%2522%257D%26pdp_npi%3D6%2540dis%2521LBP%25214060123.02%25213978920.56%2521%2521%2521300.00%2521294.00%2521%25402102ef5e17987352997378486e10de%252112000060224128172%2521sea%2521LB%2521899997372%2521ACX%25211%25210%2521n_tag%253A-29919%253Bd%253Ab7fea21c%253Bm03_new_user%253A-29894%26curPageLogUid%3DP2b3k1hc4uI6%26utparam-url%3Dscene%253Asearch%257Cquery_from%253A%257Cx_object_id%253A1005013071611592%257C_p_origin_prod%253A"
  },
  "home-square-1": {
  "title": "Thermal Imager 256×192",
  "image": "thermal-imager-256.webp",
  "size": 320,
  "ar": "افحص توزيع الحرارة على اللوحة وحدّد المناطق الساخنة أثناء التشخيص. تحقّق من خيارات العدسة والشحن.",
  "en": "Inspect heat distribution and locate hot spots during board diagnostics. Check lens and shipping options.",
  "href": "https://ad.admitad.com/g/1e8d114494625535cb9916525dc3e8/?f_id=15830&ulp=https%3A%2F%2Fs.click.aliexpress.com%2Fdeep_link.htm%3Faff_short_key%3D_c3s1yQkJ%26dl_target_url%3Dhttps%253A%252F%252Fwww.aliexpress.com%252Fitem%252F1005009612791513.html%253Fpdp_npi%253D6%252540dis%252521USD%252521430.00%252521245.10%252521%252521%252521430.00%252521245.10%252521%252540212a7b8d17987692159441680e0dc5%25252112000049631879607%252521affd%252521%252521%252521%2525211%2525210%252521%26hot_product%3D1&i=5"
},
  "home-square-2": {
  "title": "FNIRSI DSO-152",
  "image": "fnirsi-dso152.webp",
  "size": 320,
  "ar": "أوسيلوسكوب محمول لفحص الإشارات منخفضة التردد في دوائر الصيانة والتعلّم. تحقق من التوفر في بلدك.",
  "en": "Pocket oscilloscope for low-frequency signals and electronics learning. Check availability in your country.",
  "href": "https://ad.admitad.com/g/1e8d114494625535cb9916525dc3e8/?f_id=15830&ulp=https%3A%2F%2Fs.click.aliexpress.com%2Fdeep_link.htm%3Faff_short_key%3D_c3s1yQkJ%26dl_target_url%3Dhttps%253A%252F%252Fwww.aliexpress.com%252Fitem%252F1005013814840405.html%253Fpdp_npi%253D6%252540dis%252521USD%25252162.76%25252129.50%252521%252521%252521416.19%252521195.61%252521%252540212a7b8d17987561983208886e0d62%25252112000062219891125%252521affd%252521%252521%252521%2525211%2525210%252521%26hot_product%3D1&i=5"
}
};

const HOME_INLINE_OFFERS = [
  {
    "title": "FNIRSI 1013D",
    "image": "1005008568545884.webp",
    "size": 220,
    "ar": "أوسيلوسكوب رقمي بشاشة لمس وقناتين لمتابعة الإشارات وتشخيص الدوائر.",
    "en": "Dual-channel touchscreen oscilloscope for tracing signals and diagnosing circuits.",
    "href": "https://ad.admitad.com/g/1e8d114494625535cb9916525dc3e8/?f_id=15830&ulp=https%3A%2F%2Fs.click.aliexpress.com%2Fdeep_link.htm%3Faff_short_key%3D_c3s1yQkJ%26dl_target_url%3Dhttps%253A%252F%252Fwww.aliexpress.com%252Fitem%252F1005008568545884.html%253Fpdp_npi%253D6%252540dis%252521USD%252521271.44%252521260.58%252521%252521%2525211800.00%2525211728.00%252521%2525402151fd2c17987578090627564e0fc8%25252112000045754724920%252521affd%252521%252521%252521%2525211%2525210%252521%26hot_product%3D1&i=5"
  },
  {
    "title": "FNIRSI LC1020E",
    "image": "1005013803875487.webp",
    "size": 220,
    "ar": "جهاز LCR لفحص المحاثات والمكثفات والمقاومات خارج الدائرة.",
    "en": "Handheld LCR bridge for checking inductors, capacitors and resistors out of circuit.",
    "href": "https://ad.admitad.com/g/1e8d114494625535cb9916525dc3e8/?f_id=15830&ulp=https%3A%2F%2Fs.click.aliexpress.com%2Fdeep_link.htm%3Faff_short_key%3D_c3s1yQkJ%26dl_target_url%3Dhttps%253A%252F%252Fwww.aliexpress.com%252Fitem%252F1005013803875487.html%253Fpdp_npi%253D6%252540dis%252521USD%252521148.91%25252171.48%252521%252521%252521987.44%252521473.97%252521%252540214114e317987564383165725e0fde%25252112000062224479539%252521affd%252521%252521%252521%2525211%2525210%252521%26hot_product%3D1&i=5"
  },
  {
    "title": "FNIRSI DWS-200",
    "image": "1005007327187617.webp",
    "size": 220,
    "ar": "محطة لحام للمكونات الإلكترونية مع تحكم بالحرارة. تحقق من الرؤوس والملحقات.",
    "en": "Temperature-controlled electronics soldering station. Check tips and accessories.",
    "href": "https://ad.admitad.com/g/1e8d114494625535cb9916525dc3e8/?f_id=15830&ulp=https%3A%2F%2Fs.click.aliexpress.com%2Fdeep_link.htm%3Faff_short_key%3D_c3s1yQkJ%26dl_target_url%3Dhttps%253A%252F%252Fwww.aliexpress.com%252Fitem%252F1005007327187617.html%253Fpdp_npi%253D6%252540dis%252521USD%252521216.00%252521103.68%252521%252521%252521216.00%252521103.68%252521%2525402151fce817987721798056673e0d63%25252112000059781791177%252521affd%252521%252521%252521%2525211%2525210%252521%26hot_product%3D1&i=5"
  },
  {
    "title": "FNIRSI LCR-P1",
    "image": "1005013816024146.webp",
    "size": 220,
    "ar": "اختبر الترانزستورات والدايودات والمكونات الإلكترونية وتعرّف على أطرافها.",
    "en": "Test transistors, diodes and electronic components and identify their pins.",
    "href": "https://ad.admitad.com/g/1e8d114494625535cb9916525dc3e8/?f_id=15830&ulp=https%3A%2F%2Fs.click.aliexpress.com%2Fdeep_link.htm%3Faff_short_key%3D_c3s1yQkJ%26dl_target_url%3Dhttps%253A%252F%252Fwww.aliexpress.com%252Fitem%252F1005013816024146.html%253Fpdp_npi%253D6%252540dis%252521USD%25252165.97%25252160.69%252521%252521%252521437.46%252521402.46%252521%2525400b8ded7b17987563430646968e0d56%25252112000062222881802%252521affd%252521%252521%252521%2525211%2525210%252521%26hot_product%3D1&i=5"
  },
  {
    "title": "FNIRSI SWM-40",
    "image": "1005013826571277.webp",
    "size": 220,
    "ar": "جهاز لحام نقطي لأشرطة النيكل في أعمال إصلاح وتجميع البطاريات.",
    "en": "Spot welder for nickel strips in battery repair and assembly.",
    "href": "https://ad.admitad.com/g/1e8d114494625535cb9916525dc3e8/?f_id=15830&ulp=https%3A%2F%2Fs.click.aliexpress.com%2Fdeep_link.htm%3Faff_short_key%3D_c3s1yQkJ%26dl_target_url%3Dhttps%253A%252F%252Fwww.aliexpress.com%252Fitem%252F1005013826571277.html%253Fpdp_npi%253D6%252540dis%252521USD%252521105.54%25252197.10%252521%252521%252521699.86%252521643.87%252521%2525402151fd2c17987721684038520e0e5d%25252112000062286621940%252521affd%252521%252521%252521%2525211%2525210%252521%26hot_product%3D1&i=5"
  },
  {
    "title": "FNIRSI DMT-99",
    "image": "1005013750450748.webp",
    "size": 220,
    "ar": "ملتيميتر رقمي لقياسات الجهد والمقاومة والاستمرارية في تشخيص البورد.",
    "en": "Digital multimeter for voltage, resistance and continuity checks during board diagnostics.",
    "href": "https://ad.admitad.com/g/1e8d114494625535cb9916525dc3e8/?f_id=15830&ulp=https%3A%2F%2Fs.click.aliexpress.com%2Fdeep_link.htm%3Faff_short_key%3D_c3s1yQkJ%26dl_target_url%3Dhttps%253A%252F%252Fwww.aliexpress.com%252Fitem%252F1005013750450748.html%253Fpdp_npi%253D6%252540dis%252521USD%25252157.33%25252141.28%252521%252521%252521380.16%252521273.72%252521%25254021013cc617987620661806015e0df3%25252112000062100870950%252521affd%252521%252521%252521%2525211%2525210%252521%26hot_product%3D1&i=5"
  }
];

// Reuse seller-verified offers in the BoardView landing page only.
const BOARDVIEW_AFFILIATE_OFFERS = {
  "top-square-1": HOME_INLINE_OFFERS[1], // LC1020E
  "top-square-2": HOME_INLINE_OFFERS[3], // LCR-P1
  "content-banner": HOME_INLINE_OFFERS[0], // 1013D
};
const BOARDVIEW_INLINE_OFFERS = [
  HOME_AFFILIATE_OFFERS["home-square-1"], // Thermal imager
  HOME_AFFILIATE_OFFERS["home-square-2"], // DSO-152
  HOME_INLINE_OFFERS[2], // DWS-200
  HOME_INLINE_OFFERS[5], // DMT-99
  HOME_INLINE_OFFERS[4], // SWM-40 (additional visible sections)
];

function homeAffiliateMarkup(offer) {
  return `<div class="pcbrAffiliateAd">
    <img class="pcbrAffiliateAd__photo" src="/images/affiliate/${offer.image}" alt="${offer.title}" width="${offer.size}" height="${offer.size}" decoding="async">
    <div class="pcbrAffiliateAd__copy">
      <strong dir="ltr">${offer.title}</strong>
      <p class="pcbrAffiliateAd__ar">${offer.ar}</p>
      <p class="pcbrAffiliateAd__en">${offer.en}</p>
    </div>
    <a class="pcbrAffiliateAd__link" href="${offer.href.replace(/&/g, "&amp;")}" target="_blank" rel="sponsored noopener noreferrer"><b class="pcbrAffiliateAd__ar">شاهد العرض على AliExpress</b><b class="pcbrAffiliateAd__en">View offer on AliExpress</b></a>
    <small class="pcbrAffiliateAd__note pcbrAffiliateAd__ar">قد نحصل على عمولة عند الشراء.</small>
    <small class="pcbrAffiliateAd__note pcbrAffiliateAd__en">We may earn a commission on purchases.</small>
  </div>`;
}

function adSpacesMarkup(shape, slotIds, className = "", biosAffiliate = false, homeAffiliate = false, boardviewAffiliate = false) {
  const slots = slotIds.map(id => {
    const homeOffer = homeAffiliate ? HOME_AFFILIATE_OFFERS[id] : boardviewAffiliate ? BOARDVIEW_AFFILIATE_OFFERS[id] : null;
    const biosOffer = biosAffiliate && id === "top-square-1";
    const affiliate = homeOffer || biosOffer;
    const markup = homeOffer ? homeAffiliateMarkup(homeOffer) : biosOffer ? biosAffiliateMarkup() : "<span>أعلن هنا</span>";
    return `<div class="pcbrAdSlot pcbrAdSlot--${shape}${affiliate ? " pcbrAdSlot--affiliate" : ""}${affiliate && shape === "banner" ? " pcbrAdSlot--hot-banner" : ""}" data-ad-slot="${id}">${markup}</div>`;
  }).join("");
  return `<aside class="pcbrAdSpaces ${className}" aria-label="مساحات إعلانية">${slots}</aside>`;
}

class TitleAdSpaces {
  constructor(state, isImage = false, isBiosPage = false, isHomePage = false, isBoardviewPage = false) {
    this.state = state;
    this.isImage = isImage;
    this.isBiosPage = isBiosPage;
    this.isHomePage = isHomePage;
    this.isBoardviewPage = isBoardviewPage;
  }

  element(element) {
    if (this.state.inserted) return;
    this.state.inserted = true;
    const kind = this.isImage ? "image" : "title";
    element.before(`<div class="pcbrTitleAds pcbrTitleAds--${kind}${(this.isHomePage || this.isBoardviewPage) ? " pcbrTitleAds--home-affiliate" : this.isBiosPage ? " pcbrTitleAds--affiliate" : ""}">${adSpacesMarkup("square", ["top-square-1"], "pcbrAdSpaces--top", this.isBiosPage, this.isHomePage, this.isBoardviewPage)}<div class="pcbrTitleAds__center">`, { html: true });
    element.after(`</div>${adSpacesMarkup("square", ["top-square-2"], "pcbrAdSpaces--top", false, this.isHomePage, this.isBoardviewPage)}</div>`, { html: true });
  }
}

class PageAdSpaces {
  constructor(isHomePage, isBoardReference = false, isBoardviewPage = false) {
    this.isHomePage = isHomePage;
    this.isBoardReference = isBoardReference;
    this.isBoardviewPage = isBoardviewPage;
  }

  element(element) {
    const shape = this.isHomePage ? "square" : "banner";
    const slotIds = this.isHomePage
      ? ["home-square-1", "home-square-2"]
      : ["content-banner"];
    const className = this.isHomePage ? "pcbrAdSpaces--pair pcbrAdSpaces--home" : "";
    const referenceSlots = this.isBoardReference
      ? adSpacesMarkup("square", ["top-square-1", "top-square-2"], "pcbrAdSpaces--pair pcbrAdSpaces--reference")
      : "";
    const inlineOffers = this.isHomePage
      ? `<template id="pcbrHomeInlineOffers">${HOME_INLINE_OFFERS.map(homeAffiliateMarkup).join("")}${biosAffiliateMarkup()}</template>`
      : this.isBoardviewPage
        ? `<template id="pcbrBoardviewInlineOffers">${BOARDVIEW_INLINE_OFFERS.map(homeAffiliateMarkup).join("")}</template>`
        : "";
    element.append(referenceSlots + adSpacesMarkup(shape, slotIds, className, false, this.isHomePage, this.isBoardviewPage) + inlineOffers, { html: true });
  }
}

class SiteIssueLink {
  constructor(url) {
    this.href = url.pathname === "/contact" ? "#site-issue" : "/contact#site-issue";
  }

  element(element) {
    element.after(`<a class="siteIssueLink" href="${this.href}">أبلغ عن مشكلة في الموقع</a>`, { html: true });
  }
}

function isPublicContent(url) {
  return !url.pathname.startsWith("/api/") &&
    !isProtectedDownload(url.pathname) &&
    !/^\/(?:admin|login)(?:\/|\.html|$)/.test(url.pathname);
}

function withFreshPageRequest(request, url) {
  const isPage = !/\.[^/]+$/.test(url.pathname) || /\.html$/i.test(url.pathname);
  if (!isPage || !isPublicContent(url) ||
      (request.method !== "GET" && request.method !== "HEAD")) return request;

  // An asset's validators do not identify the HTML after Worker transformations.
  const headers = new Headers(request.headers);
  headers.delete("if-none-match");
  headers.delete("if-modified-since");
  return new Request(request, { headers });
}

function withHeaderUi(response, url, ranking) {
  if (response.status === 304) return response;
  const type = response.headers.get("content-type") || "";
  if (!type.toLowerCase().includes("text/html")) return response;
  const showAdSpaces = response.status === 200 && isPublicContent(url);
  const rewriter = new HTMLRewriter()
    .on("head", new HeaderUiHead(showAdSpaces, url.pathname.startsWith('/bios/')))
    .on('footer a[href="/contact"]', new SiteIssueLink(url));
  if (ranking) injectRanking(rewriter, ranking);
  if (showAdSpaces) {
    const isHomePage = url.pathname === "/" || url.pathname === "/index.html";
    const isBoardviewPage = /^\/boardview(?:\/index\.html|\/)?$/i.test(url.pathname);
    const titleAdSpaces = { inserted: false };
    const isBiosPage = /^\/bios(?:\/|$)/i.test(url.pathname);
    const isBoardReference = /^\/boardview\/item\//i.test(url.pathname);
    if (!isBoardReference) {
      rewriter.on("img.siteHeroBanner", new TitleAdSpaces(titleAdSpaces, true, isBiosPage, isHomePage, isBoardviewPage));
      rewriter.on("h1", new TitleAdSpaces(titleAdSpaces, false, isBiosPage, isHomePage, isBoardviewPage));
    }
    rewriter.on("main", new PageAdSpaces(isHomePage, isBoardReference, isBoardviewPage));
  }
  const transformed = rewriter.transform(response);
  if (!showAdSpaces) return transformed;

  const headers = new Headers(transformed.headers);
  headers.delete("etag");
  headers.delete("last-modified");
  headers.delete("content-length");
  headers.set("cache-control", "no-cache, must-revalidate");
  return new Response(transformed.body, {
    status: transformed.status,
    statusText: transformed.statusText,
    headers,
  });
}

function isProtectedDownload(pathname) {
  return pathname.startsWith("/download/") || pathname.startsWith("/downloads/");
}

async function authenticateDownload(request, env, ctx) {
  const authUrl = new URL("/api/auth/me", request.url);
  const authRequest = new Request(authUrl, {
    method: "GET",
    headers: request.headers,
  });
  return baseWorker.fetch(authRequest, env, ctx);
}

function loginRedirect(url) {
  const next = `${url.pathname}${url.search}`;
  return Response.redirect(url.origin + loginHref(next), 302);
}

const MARKET_SHARE_SITE = "https://pcbrlab.com";

const marketOgEscape = value => String(value ?? "").replace(
  /[&<>"']/g,
  c => ({
    "&": "&amp;",
    "<": "&lt;",
    ">": "&gt;",
    '"': "&quot;",
    "'": "&#39;"
  })[c]
);

async function withMarketPreview(response, url, env) {
  if (response.status !== 200 ||
      !["/market/", "/market"].includes(url.pathname) ||
      !response.headers.get("content-type")?.includes("text/html")) {
    return response;
  }

  const id = url.searchParams.get("listing");

  if (!id || !/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(id)) {
    return response;
  }

  try {
    const target = new URL(
      `/api/market/share-preview/${id}`,
      MARKET_SHARE_SITE
    );

    const result = await env.CHAT_ROOM
      .getByName("repair-market")
      .fetch(new Request(target));

    if (!result.ok) return response;

    const item = await result.json();

    const type = item.kind === "wanted" ? "مطلوب" : "للبيع";

    const title = `${type}: ${item.title}`;

    const conditions = {
      working: "مفحوصة وتعمل",
      faulty: "معطلة",
      donor: "خردة للقطع",
      untested: "غير مفحوصة",
      new: "جديدة",
      any: "حسب المطلوب"
    };

    const money = item.price == null || item.price === ""
      ? "على الاتفاق"
      : Number(item.price) === 0 && item.kind === "sale"
        ? "مجاني"
        : `${item.price} ${item.currency}`;

    const priceLabel = item.kind === "wanted" ? "الميزانية" : "السعر";

    const description = [
      `${priceLabel}: ${money}`,
      item.negotiable && item.price != null ? "قابل للتفاوض" : "",
      item.kind === "sale" ? conditions[item.condition] : "",
      `${item.city}، ${item.country}`,
      item.description
    ].filter(Boolean).join(" | ");

    const canonical = `${MARKET_SHARE_SITE}/market/?listing=${encodeURIComponent(id)}`;

    const image = item.photo
      ? `${MARKET_SHARE_SITE}/api/market/share-image/${id}/${item.photo.id}`
      : "";

    const tags = [
      `<meta property="og:site_name" content="PC Board Repair">`,
      `<meta property="og:type" content="website">`,
      `<meta property="og:title" content="${marketOgEscape(title)}">`,
      `<meta property="og:description" content="${marketOgEscape(description)}">`,
      `<meta property="og:url" content="${marketOgEscape(canonical)}">`,
      `<meta name="twitter:card" content="${image ? "summary_large_image" : "summary"}">`,
      `<meta name="twitter:title" content="${marketOgEscape(title)}">`,
      `<meta name="twitter:description" content="${marketOgEscape(description)}">`
    ];

    if (image) {
      tags.push(
        `<meta property="og:image" content="${marketOgEscape(image)}">`,
        `<meta property="og:image:type" content="${marketOgEscape(item.photo.mime)}">`,
        `<meta property="og:image:alt" content="${marketOgEscape(title)}">`,
        `<meta name="twitter:image" content="${marketOgEscape(image)}">`
      );
    }

    const transformed = new HTMLRewriter()
      .on('meta[property^="og:"]', {
        element(e) { e.remove(); }
      })
      .on('meta[name^="twitter:"]', {
        element(e) { e.remove(); }
      })
      .on("head", {
        element(e) {
          e.append(tags.join("\n"), { html: true });
        }
      })
      .transform(response);

    const headers = new Headers(transformed.headers);

    headers.delete("etag");
    headers.delete("last-modified");
    headers.delete("content-length");
    headers.set("cache-control", "no-store");

    return new Response(transformed.body, {
      status: transformed.status,
      headers
    });

  } catch {
    return response;
  }
}
export default {
  async fetch(request, env, ctx) {
    const url = new URL(request.url);
    const destination = primaryPageRedirect(url, request.method);
    if (destination) return Response.redirect(destination, request.method === "GET" || request.method === "HEAD" ? 301 : 308);

    if (url.pathname === "/api/youtube/latest") {
      return serveLatestYouTubeVideos(request, ctx);
    }

    if (isProtectedDownload(url.pathname) && (request.method === "GET" || request.method === "HEAD")) {
      const auth = await authenticateDownload(request, env, ctx);
      if (auth.status === 401) return loginRedirect(url);
      if (!auth.ok) return request.method === "HEAD"
        ? new Response(null, { status: auth.status, headers: auth.headers })
        : auth;
    }

    const response = await baseWorker.fetch(withFreshPageRequest(request, url), env, ctx);
    const home = request.method === "GET" && url.pathname === "/" &&
      response.status === 200 && /^text\/html\b/i.test(response.headers.get("content-type") || "");
    const ranking = home
      ? await homepageRanking(url, env, ctx, baseWorker)
      : null;
    const page = withHeaderUi(response, url, ranking);
    return request.method === "GET"
      ? withMarketPreview(page, url, env)
      : page;
  },
};
