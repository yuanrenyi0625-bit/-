// Offline regression for the removal of avant and bold built-in clothing.
import {readFileSync} from 'node:fs';
import {runInNewContext, Script} from 'node:vm';
import assert from 'node:assert/strict';
const html=readFileSync(new URL('../public/yixu-offline.html',import.meta.url),'utf8');
for(const [,source] of html.matchAll(/<script[^>]*>([\s\S]*?)<\/script>/g)) new Script(source);
function section(from,to){const i=html.indexOf(from),j=html.indexOf(to,i);assert(i>=0&&j>i,from);return html.slice(i,j);}
const page=runInNewContext(section('const categories =','const seedProfile =')+
  'const presetStyleIds=new Set(styles.map(x=>x.id));function styleById(id){return styles.find(s=>s.id===id)}'+
  section('function styleKeywords(','const icons =')+'({seedItems,styles,buildCandidates})',{assets:{}});
assert(!page.styles.some(s=>s.id==='avant'));
const removed=['cargo','trackJacket','asymJacket','metalPants','chunkyBoots','structuredCoat','downShort','leatherJacket','washedLongTee','parachutePants','cargoSkirt','pinstripeBlazer','hoboBag','boxyTee','starDenim'];
for(const id of removed) assert(!page.seedItems.some(i=>i.id===id),id+' still exists');
for(const item of page.seedItems){
  assert(!(item.styles||[]).includes('avant'),item.id+' retains avant');
  assert(!(item.tags||[]).includes('avant'),item.id+' retains avant tag');
  assert(!(Number(item.boldness)>=4),item.id+' remains bold');
}
for(const style of ['campus','formal','romantic','street','retro','americana']) for(const t of [12,22]){
  const candidates=page.buildCandidates(page.seedItems,style,'\u65e5\u5e38\u4e0a\u8bfe',{temp:t,feels:t,min:t-4,rain:10},'female',22);
  assert(candidates.length>=3,style+' '+t+' C has insufficient candidates');
}
console.log('PASS removed built-ins and styles; remaining styles produce candidates');
