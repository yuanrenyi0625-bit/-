// Run from the repository root with the baseline commit available locally.
import {execFileSync} from 'node:child_process';
import {readFileSync} from 'node:fs';
import {runInNewContext} from 'node:vm';
const path='public/yixu-offline.html';
const base='79461b60cba75689abfdefb4a2e4fecde9d8be90';
const old=execFileSync('git',['show',base+':'+path],{encoding:'utf8',maxBuffer:30_000_000});
const current=readFileSync(path,'utf8');
function conflicts(t,[top,bottom,shoes,...rest],midId){
  const outer=rest.find(item=>item.category==='外套');
  const mid=rest.find(item=>item.id===midId);
  if(t===30) return top.warmth>1 || bottom.warmth>2 || shoes.warmth>2 || Boolean(outer || mid);
  if(t===17) return !outer && !(mid && top.warmth+mid.warmth>=3) || /短袖|短裙|短裤/.test(top.name+bottom.name);
  const warmTop=mid ? top.warmth+mid.warmth>=4 : top.warmth>=3;
  const warmOuter=/羽绒|棉服|加厚|棉衣/.test(outer?.name) ||
    mid && outer?.warmth>=4 && /大衣/.test(outer.name);
  return !warmTop || bottom.warmth<3 || !/加绒|雪地|保暖/.test(shoes.name) || !warmOuter;
}
let fixedCloset;
for(const [version,html] of [['baseline',old],['current',current]]){
  const section=(a,b)=>html.slice(html.indexOf(a),html.indexOf(b,html.indexOf(a)));
  const {seedItems,styles,buildCandidates}=runInNewContext(
    section('const categories =','const seedProfile =')+
    'const presetStyleIds=new Set(styles.map(x=>x.id));function styleById(id){return styles.find(s=>s.id===id)}'+
    section('function styleKeywords(','const icons =')+'({seedItems,styles,buildCandidates})',{assets:{}});
  fixedCloset ??= seedItems; // identical 44 pieces across versions
  for(const t of [-5,17,30]){
    let violations=0,returned=0;
    for(const style of styles) for(const age of [15,22,35]){
      const weather={feels:t,temp:t,min:t,max:t,rain:0};
      const look=buildCandidates(fixedCloset,style.id,'日常上课',weather,'female',age)[0];
      if(!look) continue;
      returned++;
      const pieces=look.ids.map(id=>fixedCloset.find(i=>i.id===id));
      if(conflicts(t,pieces,look.midId)) violations++;
    }
    console.log(version,t+'°C',{returned,violations});
  }
}