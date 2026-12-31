import { normalizeBiosCatalog, biosCompanyCatalogPath } from './catalog-data.js?v=20261118-2';
import { archiveStem, indexSearchFields, prepareQuery, rankSearchFields } from '../search-ranking.js?v=20261230-1';

(()=>{
  'use strict';
  const dataUrl='/data/bios.json';
  const byId=id=>document.getElementById(id);
  const companyMode=document.body.dataset.biosPage==='company';
  const search=byId('biosSearch');
  const brandSelect=byId('biosBrand');
  const countEl=byId('biosResultCount');
  const results=byId('biosResults');
  const pager=byId('biosPagination');
  const reset=byId('biosReset');
  const companies=byId('biosCompanies');
  const companiesTitle=byId('biosCompaniesTitle');
  const resultsTitle=byId('biosResultsTitle');
  const nfmt=new Intl.NumberFormat('ar-LB');
  const { compare }=new Intl.Collator('en',{sensitivity:'base'});
  const PAGE_SIZE=100;
  const listing=byId('catalogPage');
  let page=1;
  let records=[];
  let searchIndex=new Map();
  let selectedCompany='';
  let brands=[];
  if(!search||!results||!countEl||!pager||!reset)return;
  const initialQuery = new URLSearchParams(location.search).get('q');
  if(initialQuery)search.value=initialQuery;

  const friendlyName=item=>String(item.file||'BIOS').replace(/\.(rar|zip|7z)$/i,'').trim();
  const fileType=item=>{const match=String(item.file||'').match(/\.(rar|zip|7z)$/i);return match?match[1].toUpperCase():'BIOS';};
  function empty(message,container=results){
    container.replaceChildren();
    const node=document.createElement('div');
    node.className='biosEmpty';node.textContent=message;container.append(node);
  }
  function biosCard(item){
    const card=document.createElement('article');card.className='biosFile';
    const head=document.createElement('div');head.className='biosFileTop';
    const company=document.createElement('span');company.className='brandTag';company.textContent=item.brand;
    const type=document.createElement('span');type.className='biosFileType';type.textContent=fileType(item);
    head.append(company,type);
    const name=document.createElement('h3');name.textContent=item.file;
    const link=document.createElement('a');link.className='biosDownload';
    link.textContent='⬇️ تحميل BIOS';link.href=item.download_url;
    link.target='_blank';link.rel='noopener noreferrer';
    card.append(head,name);
    const hash=String(item.sha256||'').toLowerCase();
    if(/^[a-f0-9]{64}$/.test(hash)){
      const details=document.createElement('details');details.className='biosFileHash muted';
      const summary=document.createElement('summary');summary.textContent='SHA-256';
      const code=document.createElement('code');code.dir='ltr';code.textContent=hash;
      details.append(summary,code);card.append(details);
    }
    card.append(link);
    return card;
  }
  function sortedCompanyItems(items){
    return items.slice().sort((a,b)=>compare(String(a.file),String(b.file)));
  }
  function buildCompanies(){
    if(!companies)return;
    companies.replaceChildren();
    brands.forEach(name=>{
      const items=sortedCompanyItems(records.filter(r=>r.brand===name));
      const tile=document.createElement('a');
      tile.className='card';tile.href=`/bios/company?brand=${encodeURIComponent(name)}`;
      const title=document.createElement('h3');title.textContent=name;
      const example=document.createElement('p');example.className='muted';
      example.textContent=items.slice(0,3).map(friendlyName).join('، ')+(items.length>3?'…':'');
      const amount=document.createElement('div');amount.className='countBadge';
      amount.textContent=`${nfmt.format(items.length)} ملف`;
      tile.append(title,example,amount);companies.append(tile);
    });
  }
  function filtered(){
    const query=prepareQuery(search.value);
    const b=companyMode?selectedCompany.toLowerCase():(brandSelect?.value||'').toLowerCase();
    return records.filter(item=>!b||item.brand.toLowerCase()===b)
      .map(item=>({item,score:query.text?rankSearchFields(searchIndex.get(item),query):1}))
      .filter(row=>row.score>0)
      .sort((a,b)=>b.score-a.score||compare(a.item.brand,b.item.brand)||compare(a.item.file,b.item.file))
      .map(row=>row.item);
  }
  function activeSearch(){return companyMode||Boolean(search.value.trim()||brandSelect?.value);}
  function renderPager(total){
    pager.replaceChildren();
    const pages=Math.ceil(total/PAGE_SIZE);
    pager.hidden=pages<=1;
    if(pages<=1)return;
    const add=(title,p,active=false,disabled=false)=>{
      const btn=document.createElement('button');btn.type='button';btn.className='pageBtn'+(active?' active':'');
      btn.textContent=title;btn.disabled=disabled;
      btn.addEventListener('click',()=>{
        page=p;render();
        document.getElementById('biosResults').scrollIntoView({behavior:'smooth',block:'start'});
      });
      pager.append(btn);
    };
    add('السابق',page-1,false,page===1);
    const start=Math.max(1,Math.min(page-2,pages-4));
    const end=Math.min(pages,start+4);
    for(let p=start;p<=end;p++)add(nfmt.format(p),p,p===page);
    add('التالي',page+1,false,page===pages);
  }
  function render(){
    const filters=!!(search.value.trim()||brandSelect?.value);
    if(listing?.childElementCount){
      listing.hidden=filters;
      if(!filters && companyMode){
        results.replaceChildren();
        pager.hidden=true;
        countEl.textContent='عدد ملفات الشركة '+byId('biosCompanyTotal').textContent;
        return;
      }
    }
    const active=activeSearch();
    if(companies)companies.hidden=active;
    if(companiesTitle)companiesTitle.hidden=active;
    if(resultsTitle)resultsTitle.hidden=!active;
    if(!active){
      results.replaceChildren();pager.hidden=true;
      countEl.textContent=`${nfmt.format(records.length)} ملف ضمن ${nfmt.format(brands.length)} شركة`;
      return;
    }
    const all=filtered();
    const pages=Math.max(1,Math.ceil(all.length/PAGE_SIZE));
    page=Math.min(Math.max(1,page),pages);
    countEl.textContent=`تم العثور على ${nfmt.format(all.length)} ملف`;
    if(!all.length){
      empty('لا توجد ملفات مطابقة. جرّب رقم البورد أو اسم الموديل بطريقة مختلفة.');
      pager.hidden=true;return;
    }
    results.replaceChildren(...all.slice((page-1)*PAGE_SIZE,page*PAGE_SIZE).map(biosCard));
    renderPager(all.length);
  }
  const changed=()=>{page=1;render();};
  search.addEventListener('input',changed);
  if(brandSelect)brandSelect.addEventListener('change',changed);
  reset.addEventListener('click',()=>{
    search.value='';if(brandSelect)brandSelect.value='';changed();search.focus();
  });
  async function load(){
    try{
      async function readCatalog(path){
        const response=await fetch(path,{cache:'default'});
        if(!response.ok)throw new Error(`HTTP ${response.status}`);
        return normalizeBiosCatalog(await response.json());
      }
      const requested=new URLSearchParams(location.search).get('brand')||'';
      const companyPath=companyMode?biosCompanyCatalogPath(requested):'';
      if(companyPath){
        try{
          records=await readCatalog(companyPath);
          if(!records.length||records.some(item=>item.brand.toLowerCase()!==requested.trim().toLowerCase()))throw new Error('Invalid company catalog');
        }catch(error){
          console.warn('BIOS company catalog unavailable; using full catalog.',error);
          records=await readCatalog(dataUrl);
        }
      }else records=await readCatalog(dataUrl);
      searchIndex=new Map(records.map(item=>[item,indexSearchFields([item.file,archiveStem(item.file)], [item.brand,item.relative_path])]));
      brands=[...new Set(records.map(i=>i.brand))].sort(compare);
      if(companyMode){
        const requested=new URLSearchParams(location.search).get('brand')||'';
        selectedCompany=brands.find(b=>b.toLowerCase()===requested.toLowerCase())||'';
        if(!selectedCompany){
          byId('biosCompanyHeading').textContent='الشركة غير موجودة';
          byId('biosCompanyDescription').textContent='اختر شركة من الفهرس الرئيسي.';
          byId('biosCompanyTotal').textContent='0';
          empty('لم يتم العثور على الشركة المطلوبة.');
          countEl.textContent='لا توجد ملفات';return;
        }
        const total=records.filter(r=>r.brand.toLowerCase()===selectedCompany.toLowerCase()).length;
        if(!document.body.hasAttribute('data-company-editorial')){
          byId('biosCompanyHeading').textContent=`ملفات BIOS — ${selectedCompany}`;
          byId('biosCompanyDescription').textContent=`تصفح ملفات BIOS الخاصة بشركة ${selectedCompany} أو ابحث برقم البورد والموديل.`;
          document.title=`${selectedCompany} BIOS | PC Board Repair`;
        }
        byId('biosCrumbBrand').textContent=selectedCompany;
        byId('biosCompanyTotal').textContent=nfmt.format(total);
        render();
      }else{
        byId('biosTotal').textContent=nfmt.format(records.length);
        byId('biosBrands').textContent=nfmt.format(brands.length);
        if(brandSelect){
          brandSelect.append(...brands.map(name=>{const option=document.createElement('option');option.value=name;option.textContent=name;return option;}));
        }
        const requestedBrand=brands.find(name=>name.toLowerCase()===requested.toLowerCase());
        if(brandSelect&&requestedBrand)brandSelect.value=requestedBrand;
        buildCompanies();render();
      }
    }catch(err){
      countEl.textContent='تعذر تحميل فهرس BIOS';
      if(listing?.childElementCount){listing.hidden=false;return;}
      empty('تعذر تحميل /data/bios.json. تأكد من إنشاء الفهرس ثم حدّث الصفحة.');
      console.error('BIOS catalog:',err);
    }
  }
  load();
})();
