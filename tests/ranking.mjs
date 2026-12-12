// node tests/ranking.mjs — no network or external dependencies.
import {readFileSync} from 'node:fs';
import {runInNewContext,Script} from 'node:vm';
import assert from 'node:assert/strict';
const html=readFileSync(new URL('../public/yixu-offline.html',import.meta.url),'utf8');
for(const [,source] of html.matchAll(/<script[^>]*>([\s\S]*?)<\/script>/g)) new Script(source);
function section(from,to){
  const i=html.indexOf(from), j=html.indexOf(to,i);
  assert(i>=0 && j>i,from);
  return html.slice(i,j);
}
const {seedItems,styles,buildCandidates,wardrobeGap,sampleLooks}=runInNewContext(
  section('const categories =','const seedProfile =')+
  'const presetStyleIds=new Set(styles.map(x=>x.id));function styleById(id){return styles.find(s=>s.id===id)}'+
  section('function styleKeywords(','const icons =')+
  '({seedItems,styles,buildCandidates,wardrobeGap,sampleLooks})',{assets:{}});
const byId=new Map(seedItems.map(i=>[i.id,i]));
let count=0;
for(const feels of [-5,0,5,8,12,15,17,18,22,23,26,30,35]){
  for(const style of styles) for(const age of [15,22,35]){
    const weather={feels,temp:22,min:feels-4,rain:feels===15?80:10};
    const args=[seedItems,style.id,'日常上课',weather,'female',age];
    const looks=buildCandidates(...args);
    assert(looks.length>0,wardrobeGap(...args));
    assert.equal(new Set(looks.map(x=>x.ids.join())).size,looks.length);
    assert.equal(sampleLooks(looks,seedItems,weather,style.name,'日常上课').length,Math.min(3,looks.length));
    if(style.id==='campus' && age===22) console.log(feels,looks[0].ids.join('+'));
    for(const look of looks){
      const items=look.ids.map(id=>byId.get(id));
      const [top,bottom,shoes]=items;
      const layer=items.find(i=>i.category==='外套');
      const mid=items.find(i=>i.id===look.midId);
      if(feels<18) assert((layer || feels>=14 && mid) && !/短袖|吊带|无袖/.test(top.name));
      if(feels<=8) assert(layer.warmth>=3);
      if(feels<=5) assert(mid ? top.warmth+mid.warmth>=(feels<=0?4:3) : top.warmth>=3);
      if(feels<=0){
        assert(/羽绒|棉服|加厚|棉衣/.test(layer.name) ||
          feels>=-5 && mid && layer.warmth>=4 && /大衣/.test(layer.name));
        assert(bottom.warmth>=3 && /保暖|雪地|加绒|棉鞋/.test(shoes.name+' '+shoes.details));
      }
      if(feels>=21) assert(!mid);
      if(feels>=23) assert(!layer);
      if(feels>=26) assert(top.warmth===1 && !items.some(i=>/加绒|雪地|羊绒/.test(i.name)));
      if(feels===15) assert(!/帆布|玛丽珍/.test(shoes.name));
      if(age<18) assert.doesNotMatch(shoes.name,/高跟|细跟/);
      count++;
    }
  }
}
const sparse=[seedItems.filter(i=>i.category!=='外套'),'campus','日常上课',{feels:0},'female'];
assert.equal(buildCandidates(...sparse).length,0);
assert.match(wardrobeGap(...sparse),/羽绒/);
const blue=[{...byId.get('stripeSky'),name:'宽松条纹衬衫',color:'灰'},byId.get('wideDenim'),byId.get('canvas'),byId.get('washedCap'),{...byId.get('moonBlack'),id:'blackbag',name:'黑色包',color:'黑'}];
const [look]=buildCandidates(blue,'street','周末出游',{feels:22});
assert(look.ids.includes('blackbag'));
assert.match(look.cue,/牛仔/);
console.log('PASS',count,'candidates');
