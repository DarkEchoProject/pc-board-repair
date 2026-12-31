import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import vm from 'node:vm';
const source=fs.readFileSync(new URL('../public/youtube-integration.js',import.meta.url),'utf8');
const data=JSON.parse(fs.readFileSync(new URL('../public/data/videos.json',import.meta.url),'utf8'));
function runtime(path, language='ar') {
  const sections=new Map(), lowerAds={matches:()=>true};
  const main={children:[lowerAds],insertBefore(s,target){assert.equal(target,lowerAds);sections.set(s.id,s);},append(s){sections.set(s.id,s);}};
  const document={readyState:'loading',addEventListener(){},querySelector:s=>s==='main'?main:null,getElementById:id=>sections.get(id),createElement:()=>({})};
  const context={window:{},location:{pathname:path},document,localStorage:{getItem:()=>language},console};
  vm.runInNewContext(source.replace(/\}\)\(\);\s*$/, 'window.relatedTest={RELATED_VIDEO_IDS,relatedRoute,addRelatedSection};})();'),context);
  return {api:context.window.relatedTest,sections};
}
test('related routes use only explicit existing video IDs and canonical variants',()=>{
  const {api}=runtime('/bios/');
  assert.equal(api.relatedRoute('/bios/index.html'),'/bios');
  assert.equal(api.relatedRoute('/diagnostics/vrm-cpu-ram.html'),'/diagnostics/vrm-cpu-ram');
  assert.equal(api.relatedRoute('/diagnostics/vrm-cpu-ram/'),'/diagnostics/vrm-cpu-ram');
  assert.equal(Object.keys(api.RELATED_VIDEO_IDS).length,6);
  for(const ids of Object.values(api.RELATED_VIDEO_IDS)){
    for(const id of ids) {
      const entry=data.find(v=>v.id===id);
      assert.ok(entry, id);
      assert.match(entry.youtube_url,/^https:\/\/www\.youtube\.com\//);
    }
  }
});
test('related BIOS videos render once in the lower content section with safe links',()=>{
  const {api,sections}=runtime('/bios/','en');
  api.addRelatedSection(data);api.addRelatedSection(data);
  assert.equal(sections.size,1);
  const html=sections.get('pcbrRelatedVideos').innerHTML;
  assert.match(html,/Related workshop videos/);
  assert.match(html,/YtzmzMmx-Rg/);
  assert.match(html,/K7ncaP4TlSc/);
  assert.doesNotMatch(html,/MYrgG9a04G8/);
  assert.match(html,/rel="noopener noreferrer"/);
  assert.doesNotMatch(html,/<iframe/);
});
test('unrelated pages and missing catalog data stay unchanged',()=>{
  for(const path of ['/','/bios/company','/boardview/','/component-testing/','/diagnostics/no-boot','/login','/admin/']){
    const {api,sections}=runtime(path);api.addRelatedSection(data);assert.equal(sections.size,0,path);
  }
  const {api,sections}=runtime('/bios/');api.addRelatedSection([]);assert.equal(sections.size,0);
});
