import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import {ohms,divider,parallel,smd,capacitor,formatValue} from '../public/diagnostics/calculators.mjs';
test('Ohm’s law derives missing V, I, R and power',()=>{
  assert.deepEqual(ohms({v:5,r:1000}),{voltage:5,current:.005,resistance:1000,power:.025});
  assert.deepEqual(ohms({i:.02,r:100}),{voltage:2,current:.02,resistance:100,power:.04});
  assert.deepEqual(ohms({v:12,i:2}),{voltage:12,current:2,resistance:6,power:24});
  for(const x of [{v:5},{v:5,i:1,r:2},{v:0,r:1},{v:-5,i:1},{v:Infinity,r:1},{v:1e308,i:1e308}]) assert.throws(()=>ohms(x));
});
test('unloaded voltage divider and parallel resistors',()=>{
  assert.equal(divider(12,10,10),6);
  assert.equal(divider(5,4,1),1);
  assert.equal(parallel(100,100),50);
  assert.ok(Math.abs(parallel(100,200)-66.6666666667)<1e-8);
  for(const args of [[0,1],[-1,10],[Infinity,1],['',5]]) assert.throws(()=>parallel(...args));
  assert.throws(()=>divider(5,0,10));
});
test('SMD codes and capacitor marking conversion',()=>{
  for(const [code,r] of [['103',10000],['1001',1000],['4R7',4.7],['R22',.22],['000',0],['0R0',0]]) assert.equal(smd(code),r);
  for(const c of ['01A','12345','', '1.2','-12','RR2']) assert.throws(()=>smd(c));
  assert.equal(capacitor('104'),100000);
  assert.equal(capacitor('472'),4700);
  for(const c of ['104K','01A','', '1.2','109','004']) assert.throws(()=>capacitor(c));
  assert.equal(formatValue(1000,'resistance'),'1 kΩ');
  assert.equal(formatValue(.005,'current'),'5 mA');
});
test('calculator discovery and canonical route',()=>{
  const root=new URL('../public/',import.meta.url);
  const page=fs.readFileSync(new URL('diagnostics/calculators.html',root),'utf8');
  for(const form of ['ohms','divider','parallel','smd','capacitor']) assert.ok(page.includes('data-calculator="'+form+'"'));
  assert.match(page,/rel="canonical" href="https:\/\/pcbrlab\.com\/diagnostics\/calculators"/);
  for(const path of ['index.html','diagnostics/index.html','component-testing/index.html']) assert.match(fs.readFileSync(new URL(path,root),'utf8'),/href="\/diagnostics\/calculators"/);
  assert.match(fs.readFileSync(new URL('../scripts/build-sitemap.mjs',import.meta.url),'utf8'),/collectHtmlPaths\('diagnostics'\)/);
});
