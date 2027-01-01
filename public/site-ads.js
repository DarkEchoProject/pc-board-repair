(() => {
  const main = document.querySelector("main");
  if (!main || !document.querySelector('[data-ad-slot="top-square-1"]')) return;

  const isHomePage = location.pathname === "/" || location.pathname === "/index.html";
  const isBoardviewPage = /^\/boardview(?:\/index\.html|\/)?$/i.test(location.pathname);
  const sectionSelector = [
    "section:not(.chatShell)", "article", "h2", "details",
    ".downloadBox", ".boardStats", ".biosStats", ".diagGrid",
    ".bootFlow", ".policyBox", ".contactHero", ".chatRules", ".chatIntroBar",
    ...(isHomePage ? [".warn"] : []),
  ].join(",");
  let scheduled = false;
  const pageOffers = isHomePage
    ? [
      ...["home-square-1", "home-square-2"].map(id => main.querySelector(`[data-ad-slot="${id}"] .pcbrAffiliateAd`)),
      ...Array.from(main.querySelector("#pcbrHomeInlineOffers")?.content.querySelectorAll(".pcbrAffiliateAd") || []),
    ]
    : isBoardviewPage
      ? Array.from(main.querySelector("#pcbrBoardviewInlineOffers")?.content.querySelectorAll(".pcbrAffiliateAd") || [])
      : [];
  const offers = pageOffers.filter(Boolean);

  function updateSpaces() {
    scheduled = false;
    const sections = Array.from(main.children).filter(element =>
      element.matches(sectionSelector) && !element.hidden &&
      getComputedStyle(element).display !== "none"
    );
    const existing = new Map(Array.from(main.children)
      .filter(element => element.matches(".pcbrAdSpaces--between"))
      .map(element => [element.dataset.adBefore, element]));

    sections.slice(1).forEach((section, index) => {
      const key = section.id || `section-${index + 2}`;
      let space = existing.get(key);
      if (!space || space.hasAttribute("data-ad-placeholder") ||
          (offers.length && !space.querySelector(".pcbrAffiliateAd"))) {
        const english = document.documentElement.lang === "en";
        space ??= document.createElement("aside");
        space.removeAttribute("data-ad-placeholder");
        space.removeAttribute("aria-hidden");
        space.className = "pcbrAdSpaces pcbrAdSpaces--between";
        space.dataset.adBefore = key;
        space.setAttribute("aria-label", english ? "Advertising spaces" : "مساحات إعلانية");
        const slot = document.createElement("div");
        slot.className = "pcbrAdSlot pcbrAdSlot--banner";
        slot.dataset.adSlot = `content-inline-${key}`;
        const label = document.createElement("span");
        label.textContent = english ? "Advertise here" : "أعلن هنا";
        const offer = offers.length ? offers[index % offers.length] : null;
        if (offer) {
          slot.classList.add("pcbrAdSlot--affiliate", "pcbrAdSlot--hot-banner");
          slot.append(offer.cloneNode(true));
        } else {
          slot.append(label);
        }
        space.replaceChildren(slot);
      }
      if (space.nextElementSibling !== section) main.insertBefore(space, section);
      existing.delete(key);
    });
    for (const space of existing.values()) space.remove();
  }

  function scheduleUpdate() {
    if (scheduled) return;
    scheduled = true;
    requestAnimationFrame(updateSpaces);
  }

  updateSpaces();
  new MutationObserver(records => {
    if (records.some(record => record.target === main ||
      (record.type === "attributes" && record.target.parentElement === main))) {
      scheduleUpdate();
    }
  }).observe(main, {
    childList: true,
    subtree: true,
    attributes: true,
    attributeFilter: ["hidden", "style", "class"],
  });
})();
