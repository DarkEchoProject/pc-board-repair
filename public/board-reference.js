(()=>{
  "use strict";
  const photos=[...document.querySelectorAll("[data-bvr-photo]")].map(el=>({el,ar:el.alt,en:el.dataset.bvrAltEn}));
  const select=document.querySelector(".bvr-language .languageSelect");
  function apply(lang){
    lang=lang==="en"?"en":"ar";
    for(const p of photos)p.el.alt=p[lang];
    if(select)select.value=lang;
    if(document.documentElement.lang!==lang)document.documentElement.lang=lang;
    if(document.documentElement.dir!==(lang==="en"?"ltr":"rtl"))document.documentElement.dir=lang==="en"?"ltr":"rtl";
  }
  function hideBroken(img){
    const figure=img.closest(".bvr-photo"),hero=img.closest(".bvr-hero");
    if(figure)figure.hidden=true;
    if(hero)hero.classList.remove("bvr-has-photo");
  }
  for(const {el} of photos){
    el.addEventListener("error",()=>hideBroken(el));
    if(el.complete&&!el.naturalWidth)hideBroken(el);
  }
  let lang="ar";try{lang=localStorage.getItem("pcbr-language")||"ar";}catch(_){}
  apply(lang);
  if(select)select.addEventListener("change",()=>{
    try{localStorage.setItem("pcbr-language",select.value);}catch(_){}
    location.reload();
  });
  window.addEventListener("pcbr:language-applied",e=>apply(e.detail?.lang));
})();
