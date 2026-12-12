// Check all 48 gallery entries, distinct image sources and the live local ranking functions.
import assert from 'node:assert/strict';
import {createHash} from 'node:crypto';
import {readFileSync} from 'node:fs';
import {gallery,similar} from '../server/inspiration.mjs';
import {runInNewContext} from 'node:vm';
const html=readFileSync(new URL('../public/yixu-offline.html',import.meta.url),'utf8');
const part=(a,b)=>html.slice(html.indexOf(a),html.indexOf(b,html.indexOf(a)));
const {seedItems,buildCandidates}=runInNewContext(
  part('const categories =','const seedProfile =')+
  'const presetStyleIds=new Set(styles.map(x=>x.id));function styleById(id){return styles.find(s=>s.id===id)}'+
  part('function styleKeywords(','const icons =')+'({seedItems,buildCandidates})',{assets:{}});
const {items,index,ready}=await gallery();
assert(ready);assert.equal(items.length,48);
const counts={},hashes=new Set(),outfits=new Set();
let hit=0,total=0;
for(const e of items){
 assert(e.region?e.author==='用户提供' && e.region.length===4:e.license==='CC BY 4.0' && e.author && e.source && e.licenseUrl);
 counts[e.style]=(counts[e.style]||0)+1;
 assert(e.traits?.method==='clip+palette+review' && e.traits.relation && e.traits.colors.length);
 hashes.add(createHash('sha256').update(readFileSync(new URL('../public/'+e.src,import.meta.url))).digest('hex')+JSON.stringify(e.region));
 for(const t of [-5,22,30]){
  const candidates=buildCandidates(seedItems,e.style,'日常上课',{temp:t,feels:t,min:t,rain:0},'female',22);
  const r=await similar({id:e.id,items:seedItems,candidates});
  assert.equal(r.method,'clip');assert.equal(r.matches.length,6);
  assert(!r.matches.some(x=>x.id===e.id));assert(candidates.some(c=>c.ids.join()===r.outfit.join()));
  if(t===22&&r.matches.slice(0,3).some(x=>items.find(y=>y.id===x.id).style===e.style))hit++;
  outfits.add(r.outfit.join());total++;
 }
}
assert.equal(hashes.size,48);assert.equal(Object.keys(counts).length,6);assert(Object.values(counts).every(n=>n>0));
console.log({counts,images:hashes.size,hit,total,distinct:outfits.size,vectors:Object.keys(index).length});