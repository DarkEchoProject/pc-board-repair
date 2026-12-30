import { BOARD_DATA_PATHS, boardPath, boardFileIdentity, normalizeBoards, normalizeSearchText as normalize, compactSearchText as compact } from "/board-catalog.js?v=20261119-1";
import { archiveStem, indexSearchFields, prepareQuery, rankSearchFields } from "/search-ranking.js?v=20261230-1";
import { normalizeBiosCatalog } from "/bios/catalog-data.js?v=20261118-2";
(()=>{
  'use strict';

  const BOARD_DATA=BOARD_DATA_PATHS;
  const sources=new Map();

  const currentLang=()=>{
    try{return localStorage.getItem('pcbr-language')==='en'?'en':'ar';}catch{return 'ar';}
  };

  function filenameOnly(path){
    const parts=String(path||'').split(/[\\/]/);
    return parts[parts.length-1]||'';
  }

  function boardValue(board){
    const raw=board?.board_number ?? board?.board ?? '';
    if(Array.isArray(raw))return raw.filter(Boolean).join(' ');
    return String(raw||'');
  }

  function typeValue(board){return String(board?.format||board?.type||'').trim();}

  const staticEntries=[
    {
      type:'boardview',url:'/boardview/hp-compaq-dc5800-c453-vrm-repair',
      titleAr:'HP Compaq dc5800 — C453 CPU VRM Repair Map',titleEn:'HP Compaq dc5800 — C453 CPU VRM Repair Map',
      subtitleAr:'Cheetah Rev A • AS# 450667-001 • SP# 461536-001 • FlexBV FZ',subtitleEn:'Cheetah Rev A • AS# 450667-001 • SP# 461536-001 • FlexBV FZ',
      keywords:'HP Compaq dc5800 HP_Compaq_dc5800 Cheetah Rev A 450667-001 461536-001 C453 R526 U46 NCP5385 NCP3488 VCORE VRM CPU boardview flexbv fz repair map مخطط خريطة اصلاح تغذية المعالج'
    },
    {
      type:'diagnostics',url:'/diagnostics/',
      titleAr:'تشخيص أعطال الكمبيوتر واللوحات الأم',titleEn:'PC & Motherboard Diagnostics',
      subtitleAr:'ابدأ من العطل الظاهر واتبع خطوات القياس بالترتيب.',subtitleEn:'Start from the visible fault and follow measurements in order.',
      keywords:'تشخيص اعطال صيانة motherboard repair diagnostics no power no display no post short circuit restart beep vrm cpu ram bios'
    },
    {
      type:'components',url:'/component-testing/',
      titleAr:'فحص القطع الإلكترونية بالأفوميتر',titleEn:'Electronic Component Testing with a Multimeter',
      subtitleAr:'ديود، مقاومة، BJT، MOSFET، مكثف، ملف، فيوز وجسر توحيد.',subtitleEn:'Diode, resistor, BJT, MOSFET, capacitor, inductor, fuse and bridge rectifier.',
      keywords:'فحص قطع افوميتر ملتيميتر multimeter diode ديود resistor مقاومة transistor ترانزستور bjt mosfet مكثف capacitor coil inductor ملف fuse فيوز bridge rectifier جسر توحيد'
    },
    {
      type:'bios',url:'/bios/',
      titleAr:'ملفات BIOS للوحات الأم',titleEn:'Motherboard BIOS Files',
      subtitleAr:'ملفات BIOS مرتبة حسب الشركة والموديل.',subtitleEn:'BIOS files organized by brand and model.',
      keywords:'bios بيوس flash spi programmer برمجة firmware ملف بيوس'
    },
    {
      type:'bios',url:'/bios/intel',
      titleAr:'Intel DH55PJ — BIOS TC0048P',titleEn:'Intel DH55PJ — BIOS TC0048P',
      subtitleAr:'ملف BIOS للوحة Intel DH55PJ — TC0048P.zip / TC0048P.BIO.',subtitleEn:'BIOS file for Intel DH55PJ — TC0048P.zip / TC0048P.BIO.',
      keywords:'intel dh55pj tc0048p tc0048p.zip tc0048p.bio bios بيوس intel desktop board'
    },
    {
      type:'community',url:'/community',
      titleAr:'غرفة الصيانة والطلبات',titleEn:'Repair Room & Requests',
      subtitleAr:'طلبات مخططات وBoardView وBIOS ومناقشة أعطال اللوحات.',subtitleEn:'Schematic, BoardView and BIOS requests plus repair discussions.',
      keywords:'غرفة الصيانة طلب مخطط schematic boardview bios مناقشة عطل repair room requests community فنيين'
    }
  ];

  function localize(entry,lang=currentLang()){
    return {
      ...entry,
      title:lang==='en'?(entry.titleEn||entry.titleAr):(entry.titleAr||entry.titleEn),
      subtitle:lang==='en'?(entry.subtitleEn||entry.subtitleAr):(entry.subtitleAr||entry.subtitleEn)
    };
  }

  function boardEntry(board){
    const brand=String(board?.brand||'Unknown').trim();
    const model=String(board?.model||'Unknown').trim();
    const boardNo=boardValue(board);
    const revision=String(board?.revision||'').trim();
    const format=typeValue(board);
    const file=String(board?.file||'');
    const fileName=filenameOnly(file);
    const details=[boardNo,revision,format].filter(Boolean).join(' • ');
    const keywords=[brand,model,boardNo,revision,format,fileName,file,'boardview','board view','خريطة','مخطط بورد'].filter(Boolean).join(' ');
    return {
      type:'boardview',
      url:boardPath(board),
      titleAr:`${brand} — ${model}`,
      titleEn:`${brand} — ${model}`,
      subtitleAr:details||fileName,
      subtitleEn:details||fileName,
      keywords,
      brand,model,boardNo,revision,format,fileName,file
    };
  }

  function indexEntry(entry){
    const title=normalize(`${entry.titleAr||''} ${entry.titleEn||''}`);
    const model=normalize(entry.model);
    const boardNo=normalize(entry.boardNo);
    const fileName=normalize(entry.fileName);
    const text=normalize([
      entry.titleAr,entry.titleEn,entry.subtitleAr,entry.subtitleEn,entry.keywords,
      entry.brand,entry.model,entry.boardNo,entry.revision,entry.format,entry.fileName
    ].filter(Boolean).join(' '));
    const [titleCompact,modelCompact,boardNoCompact,fileNameCompact,textCompact]=
      [title,model,boardNo,fileName,text].map(value=>value.replace(/\s+/g,''));
    return {...entry,_identity:indexSearchFields([entry.model,entry.boardNo,entry.fileName,archiveStem(entry.fileName)], [entry.brand,entry.revision,entry.keywords]),_search:{
      title,model,boardNo,fileName,text,titleCompact,modelCompact,boardNoCompact,fileNameCompact,textCompact
    }};
  }

  const modelReferences=[
  {
    "type": "bios",
    "url": "/bios/models/hp-prodesk-400-ms-7860",
    "titleAr": "HP ProDesk 400 — MS-7860",
    "titleEn": "HP ProDesk 400 — MS-7860",
    "subtitleAr": "صفحة BIOS مرجعية · H81 / H87",
    "subtitleEn": "BIOS reference page · H81 / H87",
    "model": "HP ProDesk 400",
    "boardNo": "MS-7860",
    "keywords": "HP ProDesk 400 — MS-7860 H81 / H87 BIOS بيوس"
  },
  {
    "type": "bios",
    "url": "/bios/models/hp-stream-11-da0y0hmb6f0",
    "titleAr": "HP Stream 11 — DA0Y0HMB6F0 Rev F",
    "titleEn": "HP Stream 11 — DA0Y0HMB6F0 Rev F",
    "subtitleAr": "صفحة BIOS مرجعية · Rev F",
    "subtitleEn": "BIOS reference page · Rev F",
    "model": "HP Stream 11",
    "boardNo": "DA0Y0HMB6F0",
    "keywords": "HP Stream 11 — DA0Y0HMB6F0 Rev F Rev F BIOS بيوس"
  },
  {
    "type": "bios",
    "url": "/bios/models/asrock-h81m-vg4",
    "titleAr": "ASRock H81M-VG4 — Rev 2.02 / 2.01",
    "titleEn": "ASRock H81M-VG4 — Rev 2.02 / 2.01",
    "subtitleAr": "صفحة BIOS مرجعية · Rev 2.02 / 2.01",
    "subtitleEn": "BIOS reference page · Rev 2.02 / 2.01",
    "model": "H81M-VG4",
    "boardNo": "H81M-VG4",
    "keywords": "ASRock H81M-VG4 — Rev 2.02 / 2.01 Rev 2.02 / 2.01 BIOS بيوس"
  },
  {
    "type": "bios",
    "url": "/bios/models/dell-optiplex-780",
    "titleAr": "Dell OptiPlex 780 — E93839 / GA0402",
    "titleEn": "Dell OptiPlex 780 — E93839 / GA0402",
    "subtitleAr": "صفحة BIOS مرجعية · GA0402",
    "subtitleEn": "BIOS reference page · GA0402",
    "model": "Dell OptiPlex 780",
    "boardNo": "E93839",
    "keywords": "Dell OptiPlex 780 — E93839 / GA0402 GA0402 BIOS بيوس"
  },
  {
    "type": "bios",
    "url": "/bios/models/dell-latitude-e5450",
    "titleAr": "Dell Latitude E5450 — LA-A901P / LA-A961P",
    "titleEn": "Dell Latitude E5450 — LA-A901P / LA-A961P",
    "subtitleAr": "صفحة BIOS مرجعية · LA-A961P · ZAM70",
    "subtitleEn": "BIOS reference page · LA-A961P · ZAM70",
    "model": "Dell Latitude E5450",
    "boardNo": "LA-A901P",
    "keywords": "Dell Latitude E5450 — LA-A901P / LA-A961P LA-A961P · ZAM70 BIOS بيوس"
  },
  {
    "type": "bios",
    "url": "/bios/models/dell-optiplex-7010",
    "titleAr": "Dell OptiPlex 7010 — BIOS",
    "titleEn": "Dell OptiPlex 7010 — BIOS",
    "subtitleAr": "صفحة BIOS مرجعية · MT/DT",
    "subtitleEn": "BIOS reference page · MT/DT",
    "model": "Dell OptiPlex 7010",
    "boardNo": "Lanikai",
    "keywords": "Dell OptiPlex 7010 — BIOS MT/DT BIOS بيوس"
  }
];
  const staticIndex=[...staticEntries,...modelReferences].map(indexEntry);

  function scoreEntry(entry,q,qCompact,tokens){
    const {title,model,boardNo,fileName,text,titleCompact,modelCompact,boardNoCompact,fileNameCompact,textCompact}=entry._search;
    let score=0;

    if(title===q)score+=120;
    if(model===q)score+=140;
    if(boardNo===q)score+=150;
    if(fileName===q)score+=130;
    if(title.startsWith(q))score+=80;
    if(model.startsWith(q))score+=90;
    if(boardNo.startsWith(q))score+=100;
    if(title.includes(q))score+=60;
    if(model.includes(q))score+=70;
    if(boardNo.includes(q))score+=80;
    if(fileName.includes(q))score+=55;
    if(text.includes(q))score+=45;

    if(qCompact){
      if(titleCompact===qCompact)score+=120;
      if(modelCompact===qCompact)score+=140;
      if(boardNoCompact===qCompact)score+=150;
      if(fileNameCompact===qCompact)score+=130;
      if(titleCompact.startsWith(qCompact))score+=70;
      if(modelCompact.startsWith(qCompact))score+=80;
      if(boardNoCompact.startsWith(qCompact))score+=90;
      if(titleCompact.includes(qCompact))score+=50;
      if(modelCompact.includes(qCompact))score+=60;
      if(boardNoCompact.includes(qCompact))score+=70;
      if(fileNameCompact.includes(qCompact))score+=45;
      if(textCompact.includes(qCompact))score+=35;
    }

    let matched=0;
    for(const token of tokens){
      if(!token)continue;
      if(title.includes(token)){score+=18;matched++;continue;}
      if(model.includes(token)){score+=20;matched++;continue;}
      if(boardNo.includes(token)){score+=22;matched++;continue;}
      if(fileName.includes(token)){score+=14;matched++;continue;}
      if(text.includes(token)){score+=8;matched++;}
    }
    if(tokens.length>1&&matched===tokens.length)score+=35;
    return matched===tokens.length||text.includes(q)||(qCompact&&textCompact.includes(qCompact))?score:0;
  }

  async function fetchEntries(path,read){
    const controller=new AbortController();
    const timeout=setTimeout(()=>controller.abort(),12000);
    try{
      const response=await fetch(path,{signal:controller.signal});
      if(!response.ok)throw new Error(`HTTP ${response.status}`);
      const entries=await read(response);
      return entries.map(indexEntry);
    }finally{
      clearTimeout(timeout);
    }
  }

  function getSource(path,read){
    if(!sources.has(path)){
      sources.set(path,fetchEntries(path,read).catch(error=>{
        sources.delete(path);
        console.warn(`PCBR site search: ${path} unavailable.`,error);
        return [];
      }));
    }
    return sources.get(path);
  }

  async function readCatalog(response){
    const rows=await response.json();
    if(!Array.isArray(rows))throw new Error('Expected a catalog array');
    return rows;
  }

  async function readBoards(response){
    const rows=await readCatalog(response);
    return normalizeBoards(rows).map(boardEntry);
  }

  async function readBios(response){
    const rows=await readCatalog(response);
    return normalizeBiosCatalog(rows)
      .map(item => {
        const name = String(item.file);
        const brand = String(item.brand || 'Other');
        return {
          type: 'bios',
          url: `/bios/?q=${encodeURIComponent(name)}&brand=${encodeURIComponent(brand)}`,
          titleAr: `BIOS — ${name}`,
          titleEn: `BIOS — ${name}`,
          subtitleAr: `ملف BIOS • ${brand}`,
          subtitleEn: `BIOS file • ${brand}`,
          keywords: `${brand} ${name} ${item.relative_path || ''} BIOS بيوس`,
          brand,
          model: name,
          fileName: name
        };
      });
  }

  async function readDiagnostics(response){
    const page=new DOMParser().parseFromString(await response.text(),'text/html');
    const entries=[];
    for(const card of page.querySelectorAll('a.diagCard[href]')){
      const url=card.getAttribute('href');
      const titleAr=card.querySelector('h2')?.textContent.trim();
      if(!titleAr||!/^\/diagnostics\/[a-z0-9-]+(?:\.html)?$/.test(url))continue;
      entries.push({
        type:'diagnostics',url,titleAr,
        titleEn:card.dataset.searchTitleEn,
        subtitleAr:card.querySelector('p')?.textContent.trim(),
        subtitleEn:card.dataset.searchSummaryEn,
        keywords:card.dataset.searchKeywords
      });
    }
    if(!entries.length)throw new Error('No diagnosis cards found');
    return entries;
  }

  async function getIndex(type='all'){
    const includes=section=>type==='all'||type===section;
    const requests=[];
    if(includes('boardview'))requests.push(...BOARD_DATA.map(path=>getSource(path,readBoards)));
    if(includes('bios'))requests.push(getSource('/data/bios.json',readBios));
    if(includes('diagnostics'))requests.push(getSource('/diagnostics/',readDiagnostics));

    const entries=(await Promise.all(requests)).flat();
    const seen=new Set();
    const dynamicIndex=entries.filter(entry=>{
      if(entry.type!=='boardview')return true;
      const key=boardFileIdentity(entry.file);
      if(seen.has(key))return false;
      seen.add(key);
      return true;
    });
    return [...dynamicIndex,...staticIndex.filter(entry=>includes(entry.type))];
  }

  async function search(query,{limit=50,type='all'}={}){
    const q=normalize(query);
    if(!q)return [];
    const qCompact=q.replace(/\s+/g,'');
    const tokens=q.split(' ').filter(Boolean);
    const index=await getIndex(type);
    const prepared=prepareQuery(query);
    return index
      .map(entry=>({entry,score:rankSearchFields(entry._identity,prepared)*10+scoreEntry(entry,q,qCompact,tokens)}))
      .filter(row=>row.score>0)
      .sort((a,b)=>b.score-a.score||String(a.entry.titleAr||'').localeCompare(String(b.entry.titleAr||''),'ar'))
      .slice(0,Math.max(1,limit))
      .map(row=>localize(row.entry));
  }

  function label(type,lang=currentLang()){
    const labels={
      all:{ar:'الكل',en:'All'},
      boardview:{ar:'BoardView',en:'BoardView'},
      bios:{ar:'BIOS',en:'BIOS'},
      diagnostics:{ar:'التشخيص',en:'Diagnostics'},
      components:{ar:'فحص القطع',en:'Component Testing'},
      community:{ar:'غرفة الصيانة',en:'Repair Room'}
    };
    return labels[type]?.[lang]||type;
  }

  window.PCBRSiteSearch={getIndex,search,normalize,compact,label,currentLang};
})();

